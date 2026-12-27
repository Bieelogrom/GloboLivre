// Gera o instalador para Windows em instalador/. "--pasta" para só na pasta já montada (para testar).
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build, Platform, Arch } from 'electron-builder';

const raiz = path.join(import.meta.dirname, '../..');
process.chdir(raiz);
const argumento = (nome) => process.argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
const saida = argumento('saida') ?? 'instalador';
const versao = argumento('versao'); // só para testar uma atualização
// Pacote de teste: aceita depuração remota (o de verdade encerra). Sai com outro nome e nunca em instalador/.
const paraTestes = process.argv.includes('--para-testes');
if (paraTestes && !path.relative(path.join(raiz, 'instalador'), path.resolve(saida)).startsWith('..') && path.parse(raiz).root === path.parse(path.resolve(saida)).root) throw new Error('--para-testes exige --saida=<pasta fora de instalador>.');
if (!paraTestes && (versao || argumento('espaco-minimo'))) throw new Error('--versao e --espaco-minimo só valem com --para-testes.');
const espacoMinimo = Number(argumento('espaco-minimo') ?? 1000); // MB; outro valor só para testar o aviso

rmSync('dist-electron', { recursive: true, force: true }); // sobra de compilações antigas não vai no pacote
execSync('npm run build', { stdio: 'inherit' });

// Licenças das bibliotecas que vão dentro do programa (as de "dependencies" e o que elas trazem).
const gerado = path.join(saida, 'gerado');
mkdirSync(gerado, { recursive: true });
const pacotes = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8' }).split(/\r?\n/).filter((p) => p.includes('node_modules'));
const textos = [...new Set(pacotes)].sort().filter((p) => existsSync(path.join(p, 'package.json'))).map((p) => {
  const j = JSON.parse(readFileSync(path.join(p, 'package.json'), 'utf8'));
  const arquivos = readdirSync(p).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f));
  const corpo = arquivos.map((f) => readFileSync(path.join(p, f), 'utf8').trim()).join('\n\n');
  return `${'='.repeat(72)}\n${j.name} ${j.version} (${j.license ?? 'ver o projeto'})\n${'='.repeat(72)}\n\n${corpo || `Licença declarada pelo pacote: ${j.license}. O pacote não traz o texto.`}\n`;
});
writeFileSync(path.join(gerado, 'LICENCAS-DE-TERCEIROS.txt'), `Bibliotecas distribuídas com o GloboLivre.\nAs licenças do Electron e do Chromium estão nos arquivos LICENSE.electron.txt e LICENSES.chromium.html.\n\n${textos.join('\n')}`);
copyFileSync('LICENSE', path.join(gerado, 'LICENCA.txt'));
writeFileSync(path.join(gerado, 'instalador.nsh'), `!define ESPACO_MINIMO_MB ${espacoMinimo}\n!include "${path.join(raiz, 'ferramentas/instalador/instalador.nsh')}"\n`);

await build({
  targets: Platform.WINDOWS.createTarget(process.argv.includes('--pasta') ? 'dir' : 'nsis', Arch.x64),
  publish: 'never',
  config: {
    appId: 'io.github.bieelogrom.globolivre',
    productName: 'GloboLivre',
    directories: { output: saida, buildResources: 'ferramentas/instalador' },
    extraMetadata: { ...(versao ? { version: versao } : {}), ...(paraTestes ? { paraTestes: true } : {}) },
    electronDist: 'node_modules/electron/dist',
    electronLanguages: ['pt-BR', 'en-US'],
    npmRebuild: false,
    publish: null, // a publicação no GitHub é feita à mão
    afterPack: ({ appOutDir }) => rmSync(path.join(appOutDir, 'resources/default_app.asar'), { force: true }), // programa de exemplo do Electron
    // Só o necessário para rodar: a tela já vem empacotada pelo Vite, e o Cesium é servido à parte.
    files: [
      'dist/**', 'dist-electron/**', 'package.json', 'src/ativos/icone.png',
      { from: 'node_modules/cesium/Build/Cesium', to: 'cesium', filter: ['Assets/**', 'ThirdParty/**', 'Widgets/**', 'Workers/**'] },
      '!**/node_modules/**',
    ],
    extraResources: [{ from: gerado, to: 'licencas', filter: ['*.txt'] }],
    fileAssociations: [{ ext: 'globolivre', name: 'GloboLivre.Projeto', description: 'Projeto do GloboLivre' }],
    electronFuses: {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
      grantFileProtocolExtraPrivileges: false,
    },
    win: { icon: 'ferramentas/instalador/icone.ico' },
    nsis: {
      artifactName: paraTestes ? 'GloboLivre-TESTE-${version}.exe' : 'GloboLivre-Instalador-${version}.exe',
      oneClick: false, perMachine: false, allowElevation: false, allowToChangeInstallationDirectory: false,
      createStartMenuShortcut: true, createDesktopShortcut: false, // a área de trabalho é opção (instalador.nsh)
      deleteAppDataOnUninstall: false, packElevateHelper: false, differentialPackage: false,
      license: path.join(gerado, 'LICENCA.txt'),
      include: path.resolve(gerado, 'instalador.nsh'),
      installerLanguages: ['pt_BR'], language: '1046',
    },
  },
});
