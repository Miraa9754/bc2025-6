const express = require('express');
const fs = require('fs');
const path = require('path');
const { Command } = require('commander');
const multer = require('multer');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

// --- 1. Commander.js ---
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

if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify([]), 'utf8');

// --- 3. Express ---
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --- 4. Swagger ---
const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Inventory API",
      version: "1.0.0",
      description: "API документація для сервісу інвентаризації"
    },
    servers: [{ url: `http://${options.host}:${options.port}` }]
  },
  apis: ["./main.js"]
};
const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// --- Multer ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, CACHE_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, uniqueSuffix + ext);
  }
});
const upload = multer({ storage });

// --- Допоміжні функції ---
const readDB = () => JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const writeDB = (data) => fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

// --- 5. Маршрути ---

// RegisterForm.html
app.get('/RegisterForm.html', (req, res) => {
  const filePath = path.join(__dirname, 'RegisterForm.html');
  if (!fs.existsSync(filePath)) return res.status(404).send("RegisterForm.html not found");
  res.sendFile(filePath);
});

// SearchForm.html
app.get('/SearchForm.html', (req, res) => {
  const filePath = path.join(__dirname, 'SearchForm.html');
  if (!fs.existsSync(filePath)) return res.status(404).send("SearchForm.html not found");
  res.sendFile(filePath);
});

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Реєстрація нової речі
 *     description: Завантаження фото та створення запису
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               inventory_name:
 *                 type: string
 *                 description: Назва речі
 *               description:
 *                 type: string
 *                 description: Опис речі
 *               photo:
 *                 type: string
 *                 format: binary
 *                 description: Фото речі
 *     responses:
 *       201:
 *         description: Успішно створено
 *       400:
 *         description: Помилка валідації
 */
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

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Отримати список всіх речей
 *     responses:
 *       200:
 *         description: Список успішно отримано
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 */
app.get('/inventory', (req, res) => {
  const db = readDB();
  const result = db.map(item => ({
    ...item,
    photoUrl: item.photo ? `/inventory/${item.id}/photo` : null
  }));
  res.json(result);
});

/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: Отримати інформацію про річ за ID
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Інформація про річ
 *       404:
 *         description: Не знайдено
 */
app.get('/inventory/:id', (req, res) => {
  const item = readDB().find(i => i.id === req.params.id);
  if (!item) return res.status(404).send('Not Found');
  res.json({ ...item, photoUrl: item.photo ? `/inventory/${item.id}/photo` : null });
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: Отримати фото речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Фото (image/jpeg)
 *       404:
 *         description: Фото або річ не знайдено
 */
app.get('/inventory/:id/photo', (req, res) => {
  const item = readDB().find(i => i.id === req.params.id);
  if (!item || !item.photo) return res.status(404).send('Not Found');

  const filePath = path.join(CACHE_DIR, item.photo);
  if (!fs.existsSync(filePath)) return res.status(404).send('File missing');

  res.setHeader('Content-Type', 'image/jpeg');
  res.sendFile(filePath);
});

/**
 * @swagger
 * /inventory/{id}:
 *   put:
 *     summary: Оновити назву або опис
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: Оновлено успішно
 *       404:
 *         description: Не знайдено
 */
app.put('/inventory/:id', (req, res) => {
  const db = readDB();
  const idx = db.findIndex(i => i.id === req.params.id);
  if (idx === -1) return res.status(404).send('Not Found');

  if (req.body.name) db[idx].name = req.body.name;
  if (req.body.description) db[idx].description = req.body.description;

  writeDB(db);
  res.json(db[idx]);
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   put:
 *     summary: Оновити фото речі
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               photo:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Фото оновлено
 *       404:
 *         description: Не знайдено
 */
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

/**
 * @swagger
 * /inventory/{id}:
 *   delete:
 *     summary: Видалити річ
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Видалено успішно
 *       404:
 *         description: Не знайдено
 */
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

/**
 * @swagger
 * /search:
 *   post:
 *     summary: Пошук речі за ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *               includePhoto:
 *                 type: string
 *                 description: 'Check "on" to include photo link in description'
 *     responses:
 *       200:
 *         description: Результат пошуку
 *       404:
 *         description: Не знайдено
 */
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
  if (allowedMethods && !allowedMethods.includes(req.method)) return res.status(405).send('Method Not Allowed');
  next();
});

// --- 404 Not Found ---
app.use((req, res) => res.status(404).send('Not Found'));

// --- 6. Запуск сервера ---
app.listen(options.port, options.host, () => {
  console.log(`Server running at http://${options.host}:${options.port}`);
  console.log(`Cache: ${CACHE_DIR}`);
});
