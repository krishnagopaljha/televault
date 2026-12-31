const http = require('http');
const fs = require('fs');
const path = require('path');
const mime = require('mime-types');

class WebDavServer {
  constructor(getRootDir, logger) {
    this.getRootDir = getRootDir;
    this.log = logger || (() => {});
    this.server = null;
    this.port = 4848;
  }

  isRunning() {
    return this.server !== null && this.server.listening;
  }

  start(port = 4848) {
    return new Promise((resolve, reject) => {
      if (this.isRunning()) {
        return resolve(this.port);
      }
      this.port = Number(port) || 4848;
      this.server = http.createServer((req, res) => {
        this._handleRequest(req, res).catch((err) => {
          this.log(`WebDAV error: ${err.message}`, 'error');
          if (!res.headersSent) {
            res.writeHead(500);
          }
          res.end();
        });
      });

      this.server.on('error', (err) => {
        this.log(`WebDAV server error: ${err.message}`, 'error');
        reject(err);
      });

      this.server.listen(this.port, '127.0.0.1', () => {
        this.log(`WebDAV drive server listening on http://127.0.0.1:${this.port}`);
        resolve(this.port);
      });
    });
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => {
        this.server = null;
        this.log('WebDAV server stopped.');
        resolve();
      });
    });
  }

  _resolveSafePath(urlPath) {
    const root = path.resolve(this.getRootDir());
    const decoded = decodeURIComponent((urlPath || '/').split('?')[0]);
    const cleaned = decoded.replace(/^\/+/, '');
    const target = path.resolve(root, cleaned);
    if (!target.startsWith(root)) {
      return null;
    }
    return { root, target, decodedPath: '/' + cleaned };
  }

  async _handleRequest(req, res) {
    const resolved = this._resolveSafePath(req.url);
    if (!resolved) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    const { target, decodedPath } = resolved;
    const method = req.method.toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(200, {
        Allow: 'OPTIONS, GET, HEAD, PUT, DELETE, MKCOL, PROPFIND, MOVE, COPY',
        DAV: '1, 2',
        'MS-Author-Via': 'DAV'
      });
      return res.end();
    }

    if (method === 'PROPFIND') {
      if (!fs.existsSync(target)) {
        res.writeHead(404);
        return res.end('Not Found');
      }
      const depth = req.headers.depth || '1';
      const responses = [this._buildPropResponse(target, decodedPath)];

      const stat = fs.statSync(target);
      if (stat.isDirectory() && depth !== '0') {
        const entries = fs.readdirSync(target);
        for (const name of entries) {
          const childPath = path.join(target, name);
          const childHref = (decodedPath.endsWith('/') ? decodedPath : decodedPath + '/') + encodeURIComponent(name);
          responses.push(this._buildPropResponse(childPath, childHref));
        }
      }

      const xml = `<?xml version="1.0" encoding="utf-8"?>\n<D:multistatus xmlns:D="DAV:">\n${responses.join('\n')}\n</D:multistatus>`;
      res.writeHead(207, {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Length': Buffer.byteLength(xml)
      });
      return res.end(xml);
    }

    if (method === 'GET' || method === 'HEAD') {
      if (!fs.existsSync(target)) {
        res.writeHead(404);
        return res.end('Not Found');
      }
      const stat = fs.statSync(target);
      if (stat.isDirectory()) {
        const entries = fs.readdirSync(target);
        const html = `<html><body><h3>Tele2FS WebDAV: ${this._escapeXml(decodedPath)}</h3><ul>${entries
          .map((e) => `<li><a href="${encodeURIComponent(e)}">${this._escapeXml(e)}</a></li>`)
          .join('')}</ul></body></html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(method === 'HEAD' ? undefined : html);
      }
      const contentType = mime.lookup(target) || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Last-Modified': stat.mtime.toUTCString()
      });
      if (method === 'HEAD') return res.end();
      return fs.createReadStream(target).pipe(res);
    }

    if (method === 'PUT') {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const writeStream = fs.createWriteStream(target);
      req.pipe(writeStream);
      writeStream.on('finish', () => {
        res.writeHead(201);
        res.end();
      });
      writeStream.on('error', (err) => {
        res.writeHead(500);
        res.end(err.message);
      });
      return;
    }

    if (method === 'MKCOL') {
      fs.mkdirSync(target, { recursive: true });
      res.writeHead(201);
      return res.end();
    }

    if (method === 'DELETE') {
      if (!fs.existsSync(target)) {
        res.writeHead(404);
        return res.end();
      }
      fs.rmSync(target, { recursive: true, force: true });
      res.writeHead(204);
      return res.end();
    }

    if (method === 'MOVE' || method === 'COPY') {
      const destHeader = req.headers.destination;
      if (!destHeader) {
        res.writeHead(400);
        return res.end('Missing Destination');
      }
      const destUrl = new URL(destHeader);
      const destResolved = this._resolveSafePath(destUrl.pathname);
      if (!destResolved) {
        res.writeHead(403);
        return res.end();
      }
      fs.mkdirSync(path.dirname(destResolved.target), { recursive: true });
      if (method === 'MOVE') {
        fs.renameSync(target, destResolved.target);
      } else {
        fs.cpSync(target, destResolved.target, { recursive: true });
      }
      res.writeHead(201);
      return res.end();
    }

    res.writeHead(405);
    res.end('Method Not Allowed');
  }

  _buildPropResponse(filePath, href) {
    const stat = fs.statSync(filePath);
    const isDir = stat.isDirectory();
    const safeHref = this._escapeXml(href);
    const resourceType = isDir ? '<D:collection/>' : '';
    const contentLength = isDir ? '' : `<D:getcontentlength>${stat.size}</D:getcontentlength>`;
    const contentType = isDir
      ? ''
      : `<D:getcontenttype>${this._escapeXml(mime.lookup(filePath) || 'application/octet-stream')}</D:getcontenttype>`;

    return `  <D:response>
    <D:href>${safeHref}</D:href>
    <D:propstat>
      <D:prop>
        <D:resourcetype>${resourceType}</D:resourcetype>
        <D:getlastmodified>${stat.mtime.toUTCString()}</D:getlastmodified>
        ${contentLength}
        ${contentType}
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>`;
  }

  _escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

module.exports = { WebDavServer };
