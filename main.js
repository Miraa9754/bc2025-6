const express = require('express');
const fs = require('fs');
const path = require('path');
const { Command } = require('commander');
const multer = require('multer');

// --- 1. Налаштування Commander.js ---
const program = new Command();
program
  .requiredOption('-h, --host <host>', 'адреса сервера')
  .requiredOption('-p, --port <port>', 'порт сервера')
  .requiredOption('-c, --cache <path>', 'шлях до директорії кешу');

program.parse(process.argv);
const options = program.opts();

// --- 2. Підготовка директорій ---
const CACHE_DIR = path.resolve(options.cache);
const DATA_FILE = path.join(process.cwd(), 'inventory.json');

if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify([]), 'utf8');
}

// --- 3. Налаштування Express ---
const app = express();

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, CACHE_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, uniqueSuffix + ext);
  }
});
const upload = multer({ storage });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const readDB = () => JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const writeDB = (data) => fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

// --- 4. Маршрути ---

// Форма для реєстрації
app.get('/RegisterForm.html', (req, res) => {
  const filePath = path.join(__dirname, 'RegisterForm.html');
  if (!fs.existsSync(filePath)) return res.status(404).send("RegisterForm.html not found");
  res.sendFile(filePath);
});

// Форма пошуку
app.get('/SearchForm.html', (req, res) => {
  const filePath = path.join(__dirname, 'SearchForm.html');
  if (!fs.existsSync(filePath)) return res.status(404).send("SearchForm.html not found");
  res.sendFile(filePath);
});

// РЕЄСТРАЦІЯ
app.post('/register', upload.single('photo'), (req, res) => {
  const { inventory_name, description } = req.body;
  if (!inventory_name) return res.status(400).send('Name is required');

  const db = readDB();
  const newItem = {
    id: Date.now().toString(),
    name: inventory_name,
    description: description || '',
    photo: req.file ? req.file.filename : null
  };

  db.push(newItem);
  writeDB(db);

  res.status(201).send(`Created with ID: ${newItem.id}`);
});

// Список інвентаря
app.get('/inventory', (req, res) => {
  const db = readDB();
  const result = db.map(item => ({
    ...item,
    photoUrl: item.photo ? `/inventory/${item.id}/photo` : null
  }));
  res.json(result);
});

// Отримання 1 елемента
app.get('/inventory/:id', (req, res) => {
  const item = readDB().find(i => i.id === req.params.id);
  if (!item) return res.status(404).send('Not Found');

  res.json({
    ...item,
    photoUrl: item.photo ? `/inventory/${item.id}/photo` : null
  });
});

// Фото
app.get('/inventory/:id/photo', (req, res) => {
  const item = readDB().find(i => i.id === req.params.id);
  if (!item || !item.photo) return res.status(404).send('Not Found');

  const filePath = path.join(CACHE_DIR, item.photo);
  if (!fs.existsSync(filePath)) return res.status(404).send('File missing');

  res.setHeader('Content-Type', 'image/jpeg');
  res.sendFile(filePath);
});

// Оновлення тексту
app.put('/inventory/:id', (req, res) => {
  const db = readDB();
  const idx = db.findIndex(i => i.id === req.params.id);
  if (idx === -1) return res.status(404).send('Not Found');

  if (req.body.name) db[idx].name = req.body.name;
  if (req.body.description) db[idx].description = req.body.description;

  writeDB(db);
  res.json(db[idx]);
});

// Оновлення фото
app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
  const db = readDB();
  const idx = db.findIndex(i => i.id === req.params.id);
  if (idx === -1) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(404).send('Not Found');
  }

  if (db[idx].photo) {
    try { fs.unlinkSync(path.join(CACHE_DIR, db[idx].photo)); } catch {}
  }

  db[idx].photo = req.file ? req.file.filename : db[idx].photo;
  writeDB(db);

  res.json(db[idx]);
});

// Видалення
app.delete('/inventory/:id', (req, res) => {
  const db = readDB();
  const item = db.find(i => i.id === req.params.id);
  if (!item) return res.status(404).send('Not Found');

  if (item.photo) {
    try { fs.unlinkSync(path.join(CACHE_DIR, item.photo)); } catch {}
  }

  const newDB = db.filter(i => i.id !== req.params.id);
  writeDB(newDB);

  res.send('Deleted');
});

// Пошук
app.post('/search', (req, res) => {
  const { id, includePhoto } = req.body;
  const db = readDB();
  const item = db.find(i => i.id === id);

  if (!item) return res.status(404).send('Not Found');

  const result = { ...item };

  if ((includePhoto === 'on' || includePhoto === true) && item.photo) {
    result.description += ` (Photo: http://${options.host}:${options.port}/inventory/${item.id}/photo)`;
  }

  res.json(result);
});

// --- 405 Method Not Allowed ---
const allowedRoutes = {
  '/register': ['POST'],
  '/inventory': ['GET'],
  '/inventory/:id': ['GET', 'PUT', 'DELETE'],
  '/inventory/:id/photo': ['GET', 'PUT'],
  '/RegisterForm.html': ['GET'],
  '/SearchForm.html': ['GET'],
  '/search': ['POST']
};

app.use((req, res, next) => {
  let normalizedPath = req.path;

  if (/^\/inventory\/[^\/]+$/.test(req.path)) normalizedPath = '/inventory/:id';
  if (/^\/inventory\/[^\/]+\/photo$/.test(req.path)) normalizedPath = '/inventory/:id/photo';

  const allowedMethods = allowedRoutes[normalizedPath];

  if (allowedMethods && !allowedMethods.includes(req.method)) {
    return res.status(405).send('Method Not Allowed');
  }

  next();
});

// --- 404 Not Found ---
app.use((req, res) => {
  res.status(404).send('Not Found');
});

// --- 5. Запуск сервера ---
app.listen(options.port, options.host, () => {
  console.log(`Server running at http://${options.host}:${options.port}`);
  console.log(`Cache: ${CACHE_DIR}`);
});
