const http = require('http');
const fs = require('fs');
const path = require('path');
const { Command } = require('commander'); // Вимагається в завданні 

// Ініціалізація Commander для роботи з аргументами
const program = new Command();

program
  .requiredOption('-h, --host <host>', 'адреса сервера')       // [cite: 38]
  .requiredOption('-p, --port <port>', 'порт сервера')         // [cite: 39]
  .requiredOption('-c, --cache <path>', 'шлях до директорії кешу'); // [cite: 40]

// Парсинг аргументів
program.parse(process.argv);
const options = program.opts();

// Логіка створення директорії кешу 
const cachePath = path.resolve(options.cache);

if (!fs.existsSync(cachePath)) {
    console.log(`Директорія ${options.cache} не існує. Створюємо...`);
    try {
        fs.mkdirSync(cachePath, { recursive: true });
        console.log('Директорію створено успішно.');
    } catch (err) {
        console.error('Помилка при створенні директорії:', err.message);
        process.exit(1);
    }
} else {
    console.log(`Використовується існуюча директорія кешу: ${options.cache}`);
}

// Створення та запуск сервера на http 
const server = http.createServer((req, res) => {
    
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Сервер працює! Лабораторна робота №6');
});

// Запуск сервера з переданими параметрами host та port
server.listen(options.port, options.host, () => {
    console.log(`Сервер запущено на http://${options.host}:${options.port}`);
});