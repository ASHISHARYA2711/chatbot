const express = require('express');
const { handleExportRequest } = require('../controllers/exportController');

const router = express.Router();

// POST /export
router.post('/', handleExportRequest);

module.exports = router;
