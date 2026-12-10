import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { retryAfter } from './request-limits';
import { AppError } from '../utils/apperror';

const testDirectory = process.env.NODE_ENV === 'test' ? process.env.STOCK_TEST_AVATAR_DIRECTORY : undefined;
const directory = testDirectory ?? fileURLToPath(new URL('../../public/avatars/', import.meta.url));

const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const avatarName = /^avatar-(?:[0-9]+|[0-9a-f-]{36})[.](?:png|jpe?g)$/i;
let processing = 0;

export async function saveAvatar(buffer: Buffer) {
    const recognized = buffer.subarray(0, 3).equals(jpegSignature) ||
        buffer.subarray(0, 8).equals(pngSignature) ||
        (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP');
    if (!recognized) throw new AppError('Invalid avatar image');
    if (processing >= 4) throw retryAfter(1);
    processing++;
    let png: Buffer;
    try {
        const image = sharp(buffer, { limitInputPixels: 50_000_000, failOn: 'warning', pages: 1 });
        const { format, width, height, pages } = await image.metadata();
        if (!width || !height || width > 12000 || height > 12000 || (pages ?? 1) !== 1) {
            throw new AppError('Invalid avatar image');
        }
        if (format !== 'jpeg' && format !== 'png' && format !== 'webp') throw new AppError('Invalid avatar image');
        png = await image.resize(50, 50, { fit: 'cover' }).png().toBuffer();
    } catch {
        throw new AppError('Invalid avatar image');
    } finally {
        processing--;
    }
    await fs.mkdir(directory, { recursive: true });
    const filename = `avatar-${randomUUID()}.png`;
    try {
        await fs.writeFile(path.join(directory, filename), png, { flag: 'wx' });
        return filename;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') await deleteAvatar(filename);
        throw error;
    }
}

export async function deleteAvatar(filename: string) {
    if (!avatarName.test(filename)) return;
    try {
        await fs.unlink(path.join(directory, filename));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Avatar cleanup failed');
    }
}

export async function readAvatar(filename: string | null) {
    if (!filename || !avatarName.test(filename)) throw new AppError('Avatar not found', 404);
    try {
        const image = await fs.readFile(path.join(directory, filename));
        return { image, type: filename.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg' };
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new AppError('Avatar not found', 404);
        throw error;
    }
}
