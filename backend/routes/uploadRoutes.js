const express = require('express');
const multer = require('multer');
const { processFileUpload } = require('../controllers/uploadController');
const router = express.Router();

// Configure Multer for memory storage (keeps files in RAM, does not write to disk)
const storage = multer.memoryStorage();

// Set up file filter and size limit (5MB)
const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
  },
  fileFilter: (req, file, cb) => {
    console.log(`[Upload Router] Receiving file: ${file.originalname}, MIME: ${file.mimetype}`);
    
    // Windows/Browsers sometimes send odd MIME types for generic files in Downloads
    const allowedMimeTypes = ['application/pdf', 'text/plain', 'text/csv', 'application/vnd.ms-excel', 'application/octet-stream'];
    const allowedExtensions = ['.pdf', '.txt', '.csv'];
    
    const isAllowedMime = allowedMimeTypes.includes(file.mimetype);
    const hasAllowedExtension = allowedExtensions.some(ext => file.originalname.toLowerCase().endsWith(ext));

    if (isAllowedMime || hasAllowedExtension) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file type. Received: ${file.mimetype}. Only PDF, TXT, and CSV are allowed.`), false);
    }
  }
});

// Middleware to catch Multer errors (like file too large)
const uploadMiddleware = (req, res, next) => {
  const uploadSingle = upload.single('document');
  
  uploadSingle(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      // A Multer error occurred when uploading (e.g. LIMIT_FILE_SIZE)
      return res.status(400).json({ error: `Upload Error: ${err.message}` });
    } else if (err) {
      // An unknown error occurred (like wrong file type)
      return res.status(400).json({ error: err.message });
    }
    // Everything went fine
    next();
  });
};

/**
 * POST /upload
 * Accepts a 'document' field in FormData.
 */
router.post('/', uploadMiddleware, processFileUpload);

module.exports = router;
