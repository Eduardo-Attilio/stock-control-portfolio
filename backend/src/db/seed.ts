import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { sql } from 'drizzle-orm';
import { seedCategories as demoCategories, seedProducts as productsData, seedOutboundMoves as outboundMoves, getSeedMoveDates as getDemoMoveDates } from './demo-data.js';
import { categories, products, sectors } from './schema/index.js';
import { personalPasswordSchema } from '../validators/auth.validator';
import type { Permission } from '../validators/user.validator';

if (process.env.NODE_ENV === 'production') {
    throw new Error('A inclusão de dados de demonstração está desativada em produção');
}

if (process.env.SEED_DEMO_DATA !== 'true') {
    throw new Error('Defina SEED_DEMO_DATA=true para habilitar a carga de dados de demonstração.');
}


if (!process.env.DATABASE_URL) {
    throw new Error('A variável de ambiente DATABASE_URL não está definida');
}

const client = postgres(process.env.DATABASE_URL, { infer: true });
const db = drizzle(client);

class SeedValidationError extends Error {}

const initialDemoSector = { id: '00000000-0000-4000-8000-000000000001', name: 'Geral' };

const demoSectors = [
    {
        name: 'Compras',
        admin: { key: 'SEED_ADMIN_COMPRAS', email: 'admin.compras@example.test' },
        employee: { key: 'SEED_USER_COMPRAS', email: 'usuario.compras@example.test' },
        catalogCreation: true,
    },
    {
        name: 'Logística',
        admin: { key: 'SEED_ADMIN_LOGISTICA', email: 'admin.logistica@example.test' },
        employee: { key: 'SEED_USER_LOGISTICA', email: 'usuario.logistica@example.test' },
        catalogCreation: false,
    },
] as const;

function readCredentials({ key, email }: { key: string; email: string }) {
    const emailKey = `${key}_EMAIL`;
    if (process.env[emailKey] !== email) {
        throw new SeedValidationError(`Configure ${emailKey} com o endereço demonstrativo ${email}.`);
    }
    const passwordKey = `${key}_PASSWORD`;
    const password = process.env[passwordKey];
    if (!password?.trim() || password === 'SUBSTITUIR_POR_SENHA_SEGURA') {
        throw new SeedValidationError(`Configure ${passwordKey} com uma senha demonstrativa.`);
    }
    if (!personalPasswordSchema.safeParse({ newPassword: password }).success) {
        throw new SeedValidationError(`A variável ${passwordKey} deve ter uma senha com pelo menos 8 caracteres e até 72 bytes em UTF-8.`);
    }
    return { email, password };
}

async function seed() {
    const masterProfile = readCredentials({ key: 'SEED_MASTER', email: 'master@example.test' });
    const sectorProfiles = demoSectors.map(({ name, admin, employee, catalogCreation }) => ({
        name, catalogCreation, admin: readCredentials(admin), employee: readCredentials(employee),
    }));
    const { createManagedAccount, insertAccount } = await import('../services/user.service');
    const { audit } = await import('../services/account-policy');
    const { hashPassword } = await import('../services/credential.service');
    const { recordMove, correctMove, reverseMove } = await import('../services/move.service');
    const masterHash = await hashPassword(masterProfile.password);
    const profiles = await Promise.all(sectorProfiles.map(async ({ name, admin, employee, catalogCreation }) => {
        const [adminHash, employeeHash] = await Promise.all([hashPassword(admin.password), hashPassword(employee.password)]);
        const permissions: Permission[] = [
            { resource: 'dashboard', operation: 'read' },
            { resource: 'categories', operation: 'read' },
            { resource: 'products', operation: 'read' },
            { resource: 'moves', operation: 'read' },
            { resource: 'moves', operation: catalogCreation ? 'create_in' : 'create_out' },
        ];
        if (catalogCreation) permissions.push(
            { resource: 'categories', operation: 'create' },
            { resource: 'products', operation: 'create' },
        );
        return { name, adminEmail: admin.email, employeeEmail: employee.email, adminHash, employeeHash, permissions };
    }));
    const moveDates = getDemoMoveDates(new Date());
    console.log('🌱 Iniciando seed...');
    const accounts = await db.transaction(async tx => {
        const [role] = await tx.execute<{ can_seed: boolean }>(sql`
            SELECT pg_has_role(current_user, relowner, 'USAGE') AS can_seed
            FROM pg_class WHERE oid = 'public.audit_events'::regclass
        `);
        if (!role?.can_seed) {
            throw new SeedValidationError('Use a conexão do proprietário das tabelas do banco demonstrativo, normalmente stock_migrator.');
        }
        // Serializa a checagem e a carga para impedir duplicação em execuções simultâneas.
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(1937010539, 2)`);
        await tx.execute(sql`LOCK TABLE public.users, public.sectors, public.admin_sectors, public.user_permissions,
            public.password_reset_codes, public.user_sessions, public.audit_events, public.categories, public.products,
            public.moves, public.move_valuations IN SHARE ROW EXCLUSIVE MODE`);

        // A migração histórica pode ter deixado o setor inicial em uma base ainda sem carga.
        const [existing] = await tx.execute<{ has_data: boolean }>(sql`
            SELECT EXISTS (SELECT 1 FROM public.users)
                OR EXISTS (SELECT 1 FROM public.admin_sectors)
                OR EXISTS (SELECT 1 FROM public.user_permissions)
                OR EXISTS (SELECT 1 FROM public.password_reset_codes)
                OR EXISTS (SELECT 1 FROM public.user_sessions)
                OR EXISTS (SELECT 1 FROM public.audit_events)
                OR EXISTS (SELECT 1 FROM public.categories)
                OR EXISTS (SELECT 1 FROM public.products)
                OR EXISTS (SELECT 1 FROM public.moves)
                OR EXISTS (SELECT 1 FROM public.move_valuations) AS has_data
        `);
        const existingSectors = await tx.select().from(sectors).limit(2);
        const [initial] = existingSectors;
        if (existing.has_data || existingSectors.length > 1 || (initial && (
            initial.id !== initialDemoSector.id || initial.name !== initialDemoSector.name ||
            initial.deletedAt || initial.createdBy || initial.updatedBy
        ))) {
            throw new SeedValidationError('A inserção de dados de demonstração requer um banco de dados de aplicação vazio.');
        }


        // Cria primeiro o Master para receber o primeiro código da sequência em uma base nova.

        const master = await insertAccount(tx, { name: 'Master', email: masterProfile.email, role: 'master', sectorId: null }, undefined, masterHash);
        if (!initial) {
            const [{ id }] = await tx.insert(sectors).values({ name: initialDemoSector.name, createdBy: master.id, updatedBy: master.id })
                .returning({ id: sectors.id });
            await audit(tx, master.id, 'create', 'sectors', id, ['name']);
        }
        const demoAccounts = [master];
        for (const { name, adminEmail, employeeEmail, adminHash, employeeHash, permissions } of profiles) {
            const [{ id }] = await tx.insert(sectors).values({ name, createdBy: master.id, updatedBy: master.id })
                .returning({ id: sectors.id });
            await audit(tx, master.id, 'create', 'sectors', id, ['name']);
            const administrator = await createManagedAccount(tx, master, {
                name: `Administrador de ${name}`, email: adminEmail, role: 'admin', sectorIds: [id],
                permissions: [...permissions, ...(['adjust', 'correct', 'reverse'] as const)
                    .map(operation => ({ resource: 'moves' as const, operation }))],
            }, adminHash);
            const employee = await createManagedAccount(tx, administrator, {
                name: `Operador de ${name}`, email: employeeEmail, role: 'user', sectorId: id, permissions,
            }, employeeHash);
            demoAccounts.push(administrator, employee);
        }

        console.log('✅ Setores e usuários criados');

        // Categorias
        const createdCategories = await tx.insert(categories).values(
            demoCategories.map(name => ({ name })),
        ).returning();


        console.log('✅ Categorias criadas com sucesso.');

        // ========================================
        // VALIDAÇÃO DAS MOVIMENTAÇÕES
        // ========================================

        // Verifica se todas as saídas correspondem às quantidades
        // definidas nos produtos e se o estoque final é válido.

        for (const [index, product] of productsData.entries()) {
            const initialQuantity = Number(product.quantity);
            const finalQuantity = initialQuantity - product.outTotal;

            const totalOutbound = outboundMoves
                .filter(([productIndex]) => productIndex === index)
                .reduce((total, [, quantity]) => total + quantity, 0);

            if (
                !Number.isInteger(initialQuantity) ||
                !Number.isInteger(product.outTotal) ||
                initialQuantity < 0 ||
                product.outTotal < 0 ||
                finalQuantity < 0
            ) {
                throw new SeedValidationError(`Quantidade inválida para o produto: ${product.name}`);
            }

            if (totalOutbound !== product.outTotal) {
                throw new SeedValidationError(`Movimentações inconsistentes para o produto: ${product.name}`);
            }
        }

        // ========================================
        // CADASTRO DOS PRODUTOS
        // ========================================

        // O saldo e o custo médio serão calculados pelas movimentações.
        const createdProducts = await tx.insert(products).values(
            productsData.map(({ categoryIndex, outTotal, quantity, unitPrice, ...product }) => ({
                ...product,
                categoryId: createdCategories[categoryIndex].id,
            }))
        ).returning();

        console.log(`✅ ${createdProducts.length} produtos criados com sucesso.`);

        // ========================================
        // MOVIMENTAÇÕES DE ENTRADA
        // ========================================

        // Distribui as entradas ao longo do período, antes das saídas de cada produto.
        const demoEvent = (createdAt: Date) => ({ createdAt, isDemo: true as const });
        for (const [index, product] of productsData.entries()) {
            await recordMove(tx, master, {
                productId: createdProducts[index].id, nature: 'normal', type: 'in',
                quantity: product.quantity, unitPrice: String(product.unitPrice),
            }, demoEvent(moveDates.inbound[index]));
        }
        const productId = createdProducts[0].id;
        const baseCost = productsData[0].unitPrice;
        const afterFirstReceipt = (seconds: number) => demoEvent(new Date(+moveDates.inbound[0] + seconds * 1000));
        const { move: receipt } = await recordMove(tx, master, {
            productId, nature: 'normal', type: 'in', quantity: '5', unitPrice: String(baseCost + 200),
        }, afterFirstReceipt(1));
        await correctMove(tx, master, { originalMoveId: receipt.id, correctedUnitPrice: String(baseCost + 150),
            expectedCorrectionCount: 0, justification: 'Conferência do custo unitário da nota fiscal demonstrativa.',
        }, afterFirstReceipt(2));
        const { move: adjustment } = await recordMove(tx, master, {
            productId, nature: 'adjustment', type: 'in', quantity: '1',
            justification: 'Ajuste de uma unidade localizada na contagem de estoque demonstrativa.',
        }, afterFirstReceipt(3));
        await reverseMove(tx, master, adjustment.id, 'Contagem final confirmou a duplicidade da unidade ajustada.', afterFirstReceipt(4));

        console.log('✅ Movimentações de entrada registradas com sucesso.');

        // ========================================
        // MOVIMENTAÇÕES DE SAÍDA
        // ========================================

        // Distribui as saídas pelos dias posteriores à entrada inicial de cada produto.
        for (const [moveIndex, [index, quantity]] of outboundMoves.entries()) {
            await recordMove(tx, master, {
                productId: createdProducts[index].id, nature: 'normal', type: 'out', quantity: String(quantity),
            }, demoEvent(moveDates.outbound[moveIndex]));
        }

        console.log('✅ Movimentações de saída registradas com sucesso.');

        // ========================================
        // RESUMO DOS DADOS DEMONSTRATIVOS
        // ========================================

        // Identifica os produtos com estoque baixo.
        const lowStockProducts = productsData.filter((product, index) => {
            const finalQuantity = Number(product.quantity) - product.outTotal + (index === 0 ? 5 : 0);
            return finalQuantity <= Number(product.minimumQuantity) * 1.1;
        });

        // Identifica os produtos sem movimentações de saída.
        const stagnantProducts = productsData.filter(
            (product) => product.outTotal === 0
        );

        // Calcula os totais de entrada e saída.
        const totalInboundQuantity = productsData.reduce(
            (total, product) => total + Number(product.quantity), 5
        );

        const totalOutboundQuantity = productsData.reduce(
            (total, product) => total + product.outTotal, 0
        );

        // Apresenta o resumo da execução.
        console.log('');
        console.log('----------------------------------------');
        console.log('📊 RESUMO DOS DADOS DEMONSTRATIVOS');
        console.log('----------------------------------------');
        console.log(`✅ Categorias cadastradas: ${createdCategories.length}`);
        console.log(`✅ Produtos cadastrados: ${createdProducts.length}`);
        console.log(`✅ Entradas normais: ${productsData.length + 1}`);
        console.log(`✅ Movimentações de saída: ${outboundMoves.length}`);
        console.log(`📦 Quantidade total de entradas normais: ${totalInboundQuantity}`);
        console.log(`📦 Quantidade total de saídas: ${totalOutboundQuantity}`);
        console.log(`⚠️ Produtos com estoque baixo: ${lowStockProducts.length}`);
        console.log(`📋 Produtos sem saídas: ${stagnantProducts.length}`);

        console.log('');
        console.log('⚠️ PRODUTOS COM ESTOQUE BAIXO');

        lowStockProducts.forEach((product) => {
            console.log(`   - ${product.name}`);
        });

        console.log('');
        console.log('📋 PRODUTOS SEM SAÍDAS');

        stagnantProducts.forEach((product) => {
            console.log(`   - ${product.name}`);
        });

        console.log('');
        return demoAccounts;
    });
    for (const { name, code } of accounts) {
        console.log(name + ' · ID ' + String(code).padStart(6, '0'));
    }
}

// Executa o seed e trata eventuais erros.
// A conexão é encerrada mesmo se ocorrer alguma falha.
seed()
    .then(() => console.log('✅ Dados demonstrativos cadastrados com sucesso.'))
    .catch((error) => {
        if (error instanceof SeedValidationError) {
            console.error(error.message);
        }
        console.error('❌ Falha na carga demonstrativa. Verifique a configuração e as migrações do banco.');
        process.exitCode = 1;
    })
    .finally(async () => {
        await client.end();
    });
