const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const port = process.env.PORT ? Number(process.env.PORT) : 3001;
const files = {
  '/': ['index.html', 'text/html'],
  '/index.html': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/game-core.js': ['game-core.js', 'text/javascript'],
  '/graphs.js': ['graphs.js', 'text/javascript'],
  '/app.js': ['app.js', 'text/javascript']
};

const server = http.createServer((req, res) => {
  const file = files[req.url.split('?')[0]];
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  const [name, type] = file;
  fs.readFile(path.join(__dirname, name), (error, data) => {
    if (error) {
      res.writeHead(500).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` }).end(data);
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Стратегические матричные игры — http://127.0.0.1:${server.address().port}`);
});
