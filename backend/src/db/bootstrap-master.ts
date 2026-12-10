import { db } from './connection';
import { provisionMaster } from './provision-master';
import { openDeliveryTerminal } from './delivery-terminal';

async function main() {
    const terminal = await openDeliveryTerminal();
    try {
        const { code, userCode } = await provisionMaster(process.env.MASTER_NAME ?? '', process.env.MASTER_EMAIL ?? '');
        await terminal.writeFile(`User ID: ${String(userCode).padStart(6, '0')}\nActivation code (15 minutes): ${code}\n`);
    } finally {
        await terminal.close();
    }
}

main().catch(() => {
    console.error('Provisioning failed. Check MASTER_NAME, MASTER_EMAIL, database migrations and master status.');
    process.exitCode = 1;
}).finally(() => db.$client.end());
