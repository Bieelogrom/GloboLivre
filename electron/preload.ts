import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('globolivre', {
  recentes: () => ipcRenderer.invoke('recentes'),
  esquecer: (caminho: string) => ipcRenderer.invoke('esquecer', caminho),
  criar: (projeto: unknown) => ipcRenderer.invoke('criar', projeto),
  abrir: (caminho?: string) => ipcRenderer.invoke('abrir', caminho),
  salvar: (projeto: unknown, caminho: string) => ipcRenderer.invoke('salvar', projeto, caminho),
  salvarArquivo: (bytes: ArrayBuffer, nome: string, tipo: string) => ipcRenderer.invoke('salvarArquivo', bytes, nome, tipo),
  escolherDados: () => ipcRenderer.invoke('escolherDados'),
  baixar: (url: string, origem: string | null) => ipcRenderer.invoke('baixar', url, origem),
  config: () => ipcRenderer.invoke('config'),
  mudarConfig: (p: unknown) => ipcRenderer.invoke('mudarConfig', p),
  favoritos: () => ipcRenderer.invoke('favoritos'),
  guardarFavoritos: (lista: unknown) => ipcRenderer.invoke('guardarFavoritos', lista),
  procurarAtualizacao: () => ipcRenderer.invoke('procurarAtualizacao'),
  aplicarAtualizacao: () => ipcRenderer.invoke('aplicarAtualizacao'),
  abrirPendente: () => ipcRenderer.invoke('abrirPendente'),
  aoPedirAbertura: (f: () => void) => {
    const ouvir = () => f();
    ipcRenderer.on('pedidoAbrir', ouvir);
    return () => { ipcRenderer.removeListener('pedidoAbrir', ouvir); };
  },
  avisarRascunho: (tem: boolean) => ipcRenderer.invoke('rascunho', tem),
  sair: () => ipcRenderer.invoke('sair'),
  permitirLocais: () => ipcRenderer.invoke('permitirLocais'),
  barrados: () => ipcRenderer.invoke('barrados'),
  aoBarrar: (f: (urls: string[]) => void) => {
    const ouvir = (_e: unknown, urls: string[]) => f(urls);
    ipcRenderer.on('barrados', ouvir);
    return () => { ipcRenderer.removeListener('barrados', ouvir); };
  },
  procurarMapas: (texto: string, tipo: string, pagina: number) => ipcRenderer.invoke('procurarMapas', texto, tipo, pagina),
  catalogoCompleto: () => ipcRenderer.invoke('catalogoCompleto'),
  detalharMapa: (id: number) => ipcRenderer.invoke('detalharMapa', id),
  aoFechar: (salvarAgora: () => Promise<void>) => {
    const f = () => salvarAgora().then(
      () => ipcRenderer.send('fechar-resposta', true),
      () => ipcRenderer.send('fechar-resposta', false),
    );
    ipcRenderer.on('fechar', f);
    return () => { ipcRenderer.removeListener('fechar', f); };
  },
});
