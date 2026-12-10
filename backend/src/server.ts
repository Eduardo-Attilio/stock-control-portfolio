import express from 'express';
import cors from 'cors';
import { corsOrigin, port } from './config/http';
import router from './routes';
import { globalErrorHandler } from './middlewares/error.middleware';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', false);
app.use((_req, res, next) => {
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
    });
    next();
});
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb', parameterLimit: 100 }));
app.use('/api', router);
app.use(globalErrorHandler);

const host = process.env.API_BIND_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
const server = app.listen(port, host, () => {
    console.log(`Server is listening on port ${port}`);
});
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
