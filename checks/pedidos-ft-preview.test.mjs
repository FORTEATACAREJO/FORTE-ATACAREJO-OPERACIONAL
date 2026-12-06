import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('Pedidos FT prepara a prévia interna somente após abrir a seção', () => {
 const source = readFileSync(new URL('../apps/web/src/PedidosFT.jsx', import.meta.url), 'utf8');
 const preview = source.match(/function JointPreview\([^\n]*\)\{([\s\S]*?)\n\}/)?.[1];

 assert.ok(preview, 'Componente de prévia interna');
 assert.match(preview, /\[prepared,setPrepared\]\s*=\s*useState\(false\)/);
 assert.match(preview, /onToggle=\{event=>\{if\(event\.currentTarget\.open\)setPrepared\(true\);\}\}/);
 assert.match(preview, /\{prepared\s*&&\s*renderPreview\(load\)\}/);
});
