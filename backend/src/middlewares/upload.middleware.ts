import multer from "multer";
import type { Request, RequestHandler } from 'express';
import { RequestBudget, retryAfter } from '../services/request-limits';
import { AppError } from '../utils/apperror';

const storage = multer.memoryStorage();

const fileFilter = (
    _req: Request,
    file: Express.Multer.File,
    callback: multer.FileFilterCallback
) => {
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
        callback(null, true);
    } else {
        callback(new AppError('Invalid avatar image'));
    }
}

const receiveAvatar = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 3,
        parts: 5,
        fieldNameSize: 32,
        fieldSize: 32 * 1024,
        headerPairs: 32,
    }
}).single('avatar');

const uploadBudget = new RequestBudget(60_000, 12);
let receiving = 0;

export const uploadAvatar: RequestHandler = (req, res, next) => {
    if (!req.is('multipart/form-data')) return next();
    uploadBudget.charge(req.identity!.userId);
    if (receiving >= 8) throw retryAfter(1);
    receiving++;
    let open = true;
    const release = () => {
        if (!open) return;
        open = false;
        receiving--;
        res.off('close', release);
    };
    res.once('close', release);
    receiveAvatar(req, res, error => {
        release();
        if (!error && req.destroyed && !req.complete) return;
        if (error instanceof multer.MulterError) {
            return next(error.code === 'LIMIT_FILE_SIZE'
                ? new AppError('Avatar is too large', 413)
                : new AppError('Invalid avatar image'));
        }
        next(error ? new AppError('Invalid avatar image') : undefined);
    });
};
