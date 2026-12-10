import { open } from 'node:fs/promises';

// Write issued credentials directly to the operator's terminal, never to stdout or log files.
export async function openDeliveryTerminal() {
    if (!process.stdout.isTTY || !process.stdin.isTTY) throw new Error('Interactive terminal required');
    const device = process.platform === 'win32' ? '\\\\.\\CONOUT$' : '/dev/tty';
    return open(device, 'r+');
}
