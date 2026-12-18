// npx tsx scripts/test-aliancas.ts — cálculos; com TEST_DB (Postgres LOCAL), também a troca da cotação.
import assert from 'node:assert/strict';
import { contextoAliancas, montarTabela, valorDoPar } from '../src/lib/aliancas/tabela';

async function main() {
    const t = montarTabela(75000);
    assert.deepEqual(t.ouro18k.map((l) => l.reais), [1800, 2025, 2175, 2400, 2700, 3000, 3300, 3900, 4500, 5100, 5700]);
    assert.deepEqual(t.ouro16k.map((l) => l.reais), [900, 1000, 1100, 1200, 1350, 1500, 1650, 1950, 2250, 2550, 2850]);
    assert.equal(t.ouro18k[0].valor, 'R$ 1.800');
    assert.equal(t.ouro16k[0].valor, 'R$ 900');
    assert.equal(valorDoPar(18, 90000, 16), 1080);
    assert.equal(valorDoPar(27, 75000, 18), 2025);
    assert.match(contextoAliancas(75000), /16k: a partir de R\$ 900/);
    assert.match(contextoAliancas(null), /indisponíveis/);
    assert.ok(!contextoAliancas(75000).includes('750'));

    const url = process.env.TEST_DB;
    if (url) {
        const host = new URL(url).hostname;
        if (host !== '127.0.0.1' && host !== 'localhost') throw new Error('TEST_DB precisa ser local');
        process.env.DATABASE_URL = url;
        const { PrismaClient } = await import('@prisma/client');
        const { PrismaPg } = await import('@prisma/adapter-pg');
        const { Pool } = await import('pg');
        const { cotacaoAtual, mudarCotacaoCore } = await import('../src/lib/aliancas/cotacao');
        const pool = new Pool({ connectionString: url });
        const db = new PrismaClient({ adapter: new PrismaPg(pool) });
        const admin = await db.user.findFirstOrThrow({ where: { role: 'ADMIN', ativo: true } });
        const gerente = await db.user.findFirstOrThrow({ where: { role: 'GERENTE', ativo: true } });
        const c0 = await cotacaoAtual(db);
        assert.equal(c0?.valorCentavos, 75000);
        const tentar = (id: string, v: number, base: string | null) => mudarCotacaoCore(db, id, { valorCentavos: v, baseId: base });
        assert.deepEqual(await tentar(gerente.id, 80000, c0!.id), { success: false, code: 'NAO_AUTORIZADO' });
        assert.equal((await tentar(admin.id, 99, c0!.id)).success, false);
        const dois = await Promise.all([tentar(admin.id, 80000, c0!.id), tentar(admin.id, 90000, c0!.id)]);
        assert.equal(dois.filter((r) => r.success).length, 1, JSON.stringify(dois));
        const velha = await tentar(admin.id, 70000, c0!.id);
        assert.deepEqual(velha, { success: false, code: 'CONFLITO_CONCORRENTE' });
        assert.equal(await db.log.count({ where: { acao: 'COTACAO_OURO_ALTERADA' } }), 1);
        await db.$disconnect();
        await pool.end();
        console.log('banco ok');
    }
    console.log('cálculos ok');
}
main().catch((e) => { console.error(e); process.exit(1); });
