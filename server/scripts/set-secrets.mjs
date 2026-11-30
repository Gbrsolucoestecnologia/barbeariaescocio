// Pede a senha do banco e a chave service_role no terminal (sem mostrar na tela) e grava no .env.
//   node server/scripts/set-secrets.mjs
import fs from 'node:fs';
import readline from 'node:readline';

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, (v) => { rl.close(); process.stdout.write('\n'); resolve(v.trim()); });
  });
}

const set = (env, key, value) =>
  new RegExp(`^${key}=.*$`, 'm').test(env) ? env.replace(new RegExp(`^${key}=.*$`, 'm'), () => `${key}=${value}`) : `${env.trimEnd()}\n${key}=${value}\n`;

let env = fs.readFileSync('.env', 'utf8');
const pw = await askHidden('Cole a SENHA DO BANCO do Supabase e tecle Enter: ');
const key = await askHidden('Cole a chave SERVICE_ROLE do Supabase e tecle Enter: ');
if (pw && pw === key) { console.log('A senha e a chave estão iguais: cole a SENHA do banco primeiro e a CHAVE depois. Nada foi salvo.'); process.exit(1); }
if (key && key.length < 30) { console.log(`A chave tem só ${key.length} caracteres: provavelmente foi copiado o texto mascarado. Use o botão Copy. Nada foi salvo.`); process.exit(1); }
if (pw) env = set(env, 'DATABASE_PASSWORD', pw);
if (key) env = set(env, 'SUPABASE_SERVICE_ROLE_KEY', key);
fs.writeFileSync('.env', env);
console.log(`Salvo no .env: senha ${pw ? 'OK' : 'VAZIA'}, chave ${key ? 'OK' : 'VAZIA'}. Pode voltar ao chat.`);
