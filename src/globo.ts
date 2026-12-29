import {
  BoundingSphere, Cartesian2, Cartesian3, Cartographic, CesiumWidget, Color, Credit, CreditDisplay, EllipsoidTerrainProvider, Entity,
  HeadingPitchRange, HeightReference, ImageryLayer, LabelGraphics, LabelStyle, Math as CMath, Matrix4, PerspectiveFrustum, PolygonGraphics, PolygonHierarchy, PolylineGraphics, Rectangle, ScreenSpaceEventHandler, ScreenSpaceEventType, Transforms,
  UrlTemplateImageryProvider, VerticalOrigin,
} from 'cesium';
import { creditoDe, doCatalogo } from './comum/catalogo';
import { aposFalha, contarVertices, LIMITE_PESADO, NIVEL_MAXIMO, nivelPara, planejar, simplificar, simplificavel, TOLERANCIAS } from './comum/desenho';
import { ICONES_MARCADOR } from './comum/icones-marcador';
import { semAntipodas } from './comum/medidas';
import { mesmaVista, type Camera, type Lugar, type Mapa, type Posicao } from './comum/projeto';
import { alturaDoChao, criarRelevo, relevoDisponivel } from './relevo';

// Não usamos o serviço Cesium ion, então o crédito é só para o motor.
CreditDisplay.cesiumCredit = new Credit('CesiumJS', true);

export interface Ponto { lat: number; lon: number; elevacao: number | null }
interface Avisos {
  camera(c: Camera): void; vista(altura: number, direcao: number, lat: number): void; ponteiro(p: Ponto | null): void; falhaNoMapa(id: string): void;
  desenho(p: Posicao): void; fimDoDesenho(): void; lugar(id: string): void;
  menu(m: PedidoDeMenu | null): void;
  /** O desenho do globo falhou e foi refeito. Em 'parcial', parte dos lugares deixou de ser desenhada. */
  desenhoFalhou?(situacao: 'recuperado' | 'parcial'): void;
}
/** Clique com o botão direito: posição na janela, ponto do globo e o lugar que está sob o ponteiro. */
export interface PedidoDeMenu { x: number; y: number; lat: number; lon: number; lugar: string | null; antes: Element | null }

/** Verdadeiro se entre os dois só mudou estar marcado: o desenho no globo pode ser reaproveitado. */
const mesmoDesenho = (a: Lugar, b: Lugar) => {
  const chaves = Object.keys(a) as (keyof Lugar)[];
  return chaves.length === Object.keys(b).length && chaves.every((k) => k === 'visivel' || a[k] === b[k]);
};

// Até esta distância (m), marcadores não são cortados pelo relevo; além dela, o globo esconde os do outro lado.
const SEMPRE_A_FRENTE = 1_200_000;

const alfinetes = new Map<string, HTMLCanvasElement>();
function alfinete(cor: string, id = 'padrao') {
  const chave = `${cor} ${id}`;
  let c = alfinetes.get(chave);
  if (!c) {
    c = Object.assign(document.createElement('canvas'), { width: 60, height: 80 });
    const g = c.getContext('2d')!;
    g.lineWidth = 5; g.strokeStyle = '#2B0F3A'; g.fillStyle = cor;
    g.beginPath(); g.arc(30, 29, 25, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(30, 77); g.closePath(); g.fill(); g.stroke();
    const icone = id === 'padrao' ? undefined : ICONES_MARCADOR.find((i) => i.id === id);
    g.fillStyle = '#FFF3DC'; g.beginPath(); g.arc(30, 29, icone ? 19 : 10, 0, 7); g.fill();
    if (icone) { // sempre ameixa sobre creme, para valer em qualquer cor de alfinete
      g.translate(16, 15); g.scale(28 / 24, 28 / 24);
      g.fillStyle = '#2B0F3A'; g.fill(new Path2D(icone.caminho), 'evenodd');
    }
    alfinetes.set(chave, c);
  }
  return c;
}

/** Único lugar que conhece o CesiumJS: o resto do programa fala com esta classe. */
const MUITOS = 300;
/** Mais perto do que isto (m), o relevo se percebe: os contornos pesados voltam a ser presos ao chão. */
const PERTO = 300_000;
/** Depois de tantas falhas, o globo para de tentar. */
const MAX_FALHAS = 4;
/** Depois deste tempo sem falhar, a contagem recomeça e o desenho completo volta. */
const ESTAVEL = 5 * 60_000;

export class GloboVivo {
  private widget!: CesiumWidget;
  private entrada!: ScreenSpaceEventHandler;
  private camadas = new Map<string, { chave: string; partes: ImageryLayer[] }>();
  private comRelevo = false;
  private querRelevo = false;
  private quadro = 0;
  private relogio!: ReturnType<typeof setInterval>;
  private mouse: Cartesian2 | null = null;
  private desenhados = new Map<string, Lugar>();
  private comNome = new Set<string>();
  private ocultos: ReadonlySet<string> = new Set();
  private fila: Lugar[] = [];
  private muitos = false;
  private quadroFila = 0;
  private voo = 0;
  private temporarios: Entity[] = [];
  private desenhando = false;
  private escala = 1;
  private botaoDireito: { x: number; y: number; arrastou: boolean; antes: Element | null } | null = null;
  private vigia: (() => void) | null = null;
  private aMostrar: string[] = [];
  private quadroMostrar = 0;
  private desligar: () => void = () => {};
  private listaDeMapas: Mapa[] = [];
  private listaDeLugares: Lugar[] = [];
  private tracado: [Posicao[] | null, boolean] = [null, false];
  /** Projeto com muitos vértices: linhas e polígonos são desenhados conforme a distância. */
  private pesado = false;
  private detalhes = new Map<string, { nivel: number; chao: boolean }>();
  private simplificados = new WeakMap<Posicao[], Posicao[][]>();
  private areas = new WeakMap<Posicao[], [number, number, number, number]>();
  private falhas = 0;
  private recuperando = false;
  private destruido = false;
  /** Falso enquanto não há globo: entre uma falha e a volta dele, ou para sempre se não voltar. */
  private vivo = false;
  private criacoesFalhas = 0;
  private relogioEstavel: ReturnType<typeof setTimeout> | undefined;
  private voltouEm = -Infinity;
  /** O desenho completo voltou e derrubou o globo de novo: não se tenta outra vez nesta sessão. */
  private semVolta = false;
  private ultimaCamera: Camera;

  constructor(private alvo: HTMLElement, inicial: Camera, private avisos: Avisos) {
    this.ultimaCamera = inicial;
    this.montar(inicial);
  }

  private montar(inicial: Camera) {
    const avisos = this.avisos;
    this.widget = new CesiumWidget(this.alvo, {
      baseLayer: false, requestRenderMode: true, maximumRenderTimeChange: Infinity, msaaSamples: 4, showRenderLoopErrors: false,
    });
    const { scene, camera } = this.widget;
    this.vivo = true;
    // Um erro de desenho para o motor: o globo é refeito no lugar, sem o painel dele e sem fechar o projeto.
    // Só vale o globo atual: ao ser destruído, o antigo solta o contexto gráfico, o que pareceria outra falha.
    const widget = this.widget, desenhar = widget.render.bind(widget);
    const falha = () => { if (widget === this.widget) this.falhou(); };
    scene.renderError.addEventListener(falha);
    widget.render = () => { try { desenhar(); } catch (e) { falha(); throw e; } };
    scene.canvas.addEventListener('webglcontextlost', falha);
    scene.globe.baseColor = Color.fromCssColorString('#3b1c4c');
    camera.setView({
      destination: Cartesian3.fromDegrees(inicial.lon, inicial.lat, inicial.altura),
      orientation: { heading: CMath.toRadians(inicial.direcao), pitch: CMath.toRadians(inicial.inclinacao), roll: 0 },
    });
    camera.percentageChanged = 0.01;
    const vista = () => avisos.vista(camera.positionCartographic.height, CMath.toDegrees(camera.heading), CMath.toDegrees(camera.positionCartographic.latitude));
    camera.changed.addEventListener(vista);
    let anterior = this.camera(), avisada = anterior;
    const parou = () => { avisada = this.camera(); vista(); avisos.camera(avisada); this.atualizarPonteiro(); this.nomearVisiveis(); this.atualizarDetalhe(); };
    camera.moveEnd.addEventListener(parou);
    // O motor só avisa que a câmera parou se ela ficar idêntica por meio segundo; um tremor invisível adia isso sem fim.
    this.relogio = setInterval(() => {
      const c = this.camera();
      if (mesmaVista(c, anterior) && !mesmaVista(c, avisada)) parou();
      anterior = c;
    }, 700);
    avisos.vista(inicial.altura, inicial.direcao, inicial.lat);
    this.entrada = new ScreenSpaceEventHandler(scene.canvas);
    this.entrada.setInputAction((m: { endPosition: Cartesian2 }) => {
      this.mouse = m.endPosition.clone();
      this.atualizarPonteiro();
    }, ScreenSpaceEventType.MOUSE_MOVE);
    this.entrada.setInputAction((m: { position: Cartesian2 }) => {
      if (this.desenhando) {
        const p = this.ponto(m.position);
        if (p) avisos.desenho([p.lon, p.lat]);
        return;
      }
      const id = (scene.pick(m.position) as { id?: unknown } | undefined)?.id;
      if (id instanceof Entity && this.desenhados.has(id.id)) avisos.lugar(id.id);
    }, ScreenSpaceEventType.LEFT_CLICK);
    this.entrada.setInputAction(() => { if (this.desenhando) avisos.fimDoDesenho(); }, ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    // Com o mouse parado, o lugar sob ele muda quando a câmera anda (ver `parou`) ou o relevo termina de carregar.
    scene.globe.tileLoadProgressEvent.addEventListener((faltam: number) => { if (faltam === 0) this.atualizarPonteiro(); });
    this.ouvirBotaoDireito(scene.canvas);
  }

  private falhou() {
    if (this.recuperando || this.destruido) return;
    this.recuperando = true;
    clearTimeout(this.relogioEstavel);
    if (performance.now() - this.voltouEm < ESTAVEL) this.semVolta = true;
    setTimeout(() => this.recuperar()); // fora do desenho que falhou
  }

  private recuperar() {
    if (this.destruido) return;
    // Com globo, foi o desenho que falhou; sem ele, foi a criação do novo.
    if (this.vivo) { this.ultimaCamera = this.camera(); this.falhas++; } else this.criacoesFalhas++;
    // Sem laço: depois do limite, o globo fica como está e o resto da tela continua.
    if (this.falhas + this.criacoesFalhas > MAX_FALHAS) { this.avisos.desenhoFalhou?.('parcial'); return; }
    this.soltar();
    try {
      this.montar(this.ultimaCamera);
      this.recuperando = false;
      this.mapas(this.listaDeMapas);
      this.lugares(this.listaDeLugares, this.ocultos);
      this.rascunho(...this.tracado);
      const relevo = this.querRelevo;
      this.querRelevo = false;
      this.relevo(relevo);
    } catch {
      // Sem memória ou com a placa travada, criar de novo também falha: espera um pouco e tenta outra vez.
      this.recuperando = true;
      this.soltar();
      setTimeout(() => this.recuperar(), 1000);
      return;
    }
    this.criacoesFalhas = 0;
    this.relogioEstavel = setTimeout(() => this.voltarAoNormal(), ESTAVEL);
    this.avisos.desenhoFalhou?.(this.falhas === 1 ? 'recuperado' : 'parcial');
  }

  /** Um bom tempo sem falhar: a falha era passageira (o driver reiniciou, faltou memória por um instante). */
  private voltarAoNormal() {
    if (!this.vivo || this.recuperando || this.semVolta) return;
    this.falhas = 0;
    this.voltouEm = performance.now();
    this.lugares(this.listaDeLugares, this.ocultos);
  }

  /** Desfaz o globo, mesmo pela metade, e esquece o que só valia nele. O que foi pedido pela tela fica. */
  private soltar() {
    this.vivo = false;
    this.desmontar();
    this.alvo.replaceChildren();
    this.camadas = new Map(); this.desenhados.clear(); this.comNome.clear(); this.detalhes.clear();
    this.temporarios = []; this.fila = []; this.aMostrar = []; this.botaoDireito = null;
    this.muitos = false; this.pesado = false; this.comRelevo = false; this.voo++;
  }

  private desmontar() {
    cancelAnimationFrame(this.quadroMostrar);
    cancelAnimationFrame(this.quadroFila);
    cancelAnimationFrame(this.quadro);
    clearInterval(this.relogio);
    // Depois de uma falha, o motor pode não conseguir se desfazer por inteiro.
    for (const passo of [() => this.desligar(), () => this.vigia?.(), () => this.entrada.destroy(), () => this.widget.destroy()]) {
      try { passo(); } catch { /* já desfeito, ou nem chegou a existir */ }
    }
  }

  /** Arrastar com o botão direito é o zoom do Cesium; só o clique parado abre o menu. */
  private ouvirBotaoDireito(canvas: HTMLCanvasElement) {
    const aperta = (e: PointerEvent) => {
      if (e.button === 2) this.botaoDireito = { x: e.clientX, y: e.clientY, arrastou: false, antes: document.activeElement };
      else this.botaoDireito = null;
    };
    const move = (e: PointerEvent) => {
      const b = this.botaoDireito;
      if (b && Math.hypot(e.clientX - b.x, e.clientY - b.y) > 4) b.arrastou = true;
    };
    const solta = (e: PointerEvent) => {
      const b = this.botaoDireito;
      if (e.button !== 2 || !b) return;
      this.botaoDireito = null;
      if (b.arrastou || this.desenhando || e.target !== canvas) return;
      this.pedirMenu(e, b.antes);
    };
    const semMenuDoNavegador = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', aperta);
    canvas.addEventListener('contextmenu', semMenuDoNavegador);
    addEventListener('pointermove', move, true);
    addEventListener('pointerup', solta, true);
    this.desligar = () => {
      canvas.removeEventListener('pointerdown', aperta);
      canvas.removeEventListener('contextmenu', semMenuDoNavegador);
      removeEventListener('pointermove', move, true);
      removeEventListener('pointerup', solta, true);
    };
  }

  private pedirMenu(e: { offsetX: number; offsetY: number; clientX: number; clientY: number }, antes: Element | null) {
    const tela = new Cartesian2(e.offsetX, e.offsetY);
    const id = (this.widget.scene.pick(tela) as { id?: unknown } | undefined)?.id;
    const lugar = id instanceof Entity ? this.desenhados.get(id.id) : undefined;
    // Num marcador vale o ponto dele, não o chão que aparece atrás do alfinete.
    const chao = lugar?.tipo === 'ponto' ? { lon: lugar.pontos[0][0], lat: lugar.pontos[0][1] } : this.ponto(tela);
    const ponto = chao ?? (lugar && { lon: lugar.pontos[0][0], lat: lugar.pontos[0][1] });
    if (!ponto) { this.avisos.menu(null); return; } // céu
    this.avisos.menu({ x: e.clientX, y: e.clientY, lat: ponto.lat, lon: ponto.lon, lugar: lugar?.id ?? null, antes });
  }

  /** Chama `f` uma vez quando a câmera sair de onde está agora. Devolve como parar de vigiar. */
  aoMoverCamera(f: () => void): () => void {
    if (!this.vivo) return () => {};
    this.vigia?.();
    const { scene, camera } = this.widget;
    const posicao = camera.positionWC.clone(), direcao = camera.directionWC.clone();
    const folga = Math.max(1, camera.positionCartographic.height * 0.02);
    const parar = scene.preRender.addEventListener(() => {
      if (Cartesian3.distance(posicao, camera.positionWC) < folga && Cartesian3.distance(direcao, camera.directionWC) < 0.02) return;
      this.vigia?.();
      f();
    });
    this.vigia = () => { parar(); this.vigia = null; };
    return () => this.vigia?.();
  }

  /** Põe o ponto no centro da tela, sem mudar a distância, a direção e a inclinação. */
  centralizar(lat: number, lon: number) {
    if (!this.vivo) return;
    const { scene, camera, canvas } = this.widget;
    const g = Cartographic.fromDegrees(lon, lat);
    const alvo = Cartesian3.fromRadians(g.longitude, g.latitude, this.comRelevo ? scene.globe.getHeight(g) ?? 0 : 0);
    const raio = camera.getPickRay(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2));
    const centro = raio && scene.globe.pick(raio, scene);
    this.voo++;
    camera.flyToBoundingSphere(new BoundingSphere(alvo, 1), {
      duration: 0.8,
      offset: new HeadingPitchRange(camera.heading, camera.pitch, centro ? Cartesian3.distance(camera.positionWC, centro) : camera.positionCartographic.height),
    });
    scene.requestRender();
  }

  /** Os nomes dos lugares no globo acompanham o tamanho da fonte escolhido. */
  fonte(escala: number) {
    if (escala === this.escala) return;
    this.escala = escala;
    if (!this.vivo) return;
    for (const id of this.comNome) this.nomear(this.desenhados.get(id)!, true);
    this.redesenharPorUmTempo();
  }

  camera(): Camera {
    if (!this.vivo) return this.ultimaCamera;
    const c = this.widget.camera, p = c.positionCartographic;
    return {
      lon: CMath.toDegrees(p.longitude), lat: CMath.toDegrees(p.latitude), altura: p.height,
      direcao: CMath.toDegrees(c.heading), inclinacao: CMath.toDegrees(c.pitch),
    };
  }

  private atualizarPonteiro() {
    if (!this.mouse) return;
    cancelAnimationFrame(this.quadro);
    this.quadro = requestAnimationFrame(() => { if (this.mouse) this.avisos.ponteiro(this.ponto(this.mouse)); });
  }

  private ponto(tela: Cartesian2): Ponto | null {
    const { scene, camera } = this.widget;
    const raio = camera.getPickRay(tela);
    // Enquanto o relevo é trocado, o chão ainda não existe por um instante: vale o globo liso.
    const lugar = (raio && scene.globe.pick(raio, scene)) ?? camera.pickEllipsoid(tela, scene.globe.ellipsoid);
    if (!lugar) return null;
    const g = scene.globe.ellipsoid.cartesianToCartographic(lugar);
    const h = this.comRelevo ? scene.globe.getHeight(g) : undefined;
    return { lat: CMath.toDegrees(g.latitude), lon: CMath.toDegrees(g.longitude), elevacao: h ?? null };
  }

  /** O primeiro mapa da lista fica por cima. Mapas que não mudaram são reaproveitados. */
  mapas(lista: Mapa[]) {
    this.listaDeMapas = lista;
    if (!this.vivo) return;
    const camadas = this.widget.scene.imageryLayers;
    camadas.removeAll(false);
    const novas: typeof this.camadas = new Map();
    for (const m of [...lista].reverse()) {
      const chave = JSON.stringify([m.url, creditoDe(m), m.nivelMax]);
      let item = this.camadas.get(m.id);
      if (item?.chave === chave) this.camadas.delete(m.id);
      else item = { chave, partes: this.criarCamadas(m) };
      for (const parte of item.partes) {
        parte.alpha = m.alfa;
        parte.show = m.visivel;
        camadas.add(parte);
      }
      novas.set(m.id, item);
    }
    for (const { partes } of this.camadas.values()) for (const p of partes) p.destroy();
    this.camadas = novas;
    this.widget.scene.requestRender();
  }

  private criarCamadas(m: Mapa): ImageryLayer[] {
    const credito = creditoDe(m);
    const provedor = new UrlTemplateImageryProvider({
      // {bbox-epsg-3857} é o pedido de um mapa WMS: a área do quadro, em metros.
      url: m.url.replaceAll('{-y}', '{reverseY}').replaceAll('{bbox-epsg-3857}', '{westProjected},{southProjected},{eastProjected},{northProjected}'),
      maximumLevel: m.nivelMax,
      credit: credito ? new Credit(credito.replace(/&/g, '&amp;').replace(/</g, '&lt;'), true) : undefined,
    });
    provedor.errorEvent.addEventListener(() => this.avisos.falhaNoMapa(m.id));
    const partes = [new ImageryLayer(provedor)];
    const detalhe = doCatalogo(m)?.detalhe;
    if (detalhe) partes.push(new ImageryLayer(new UrlTemplateImageryProvider({ url: detalhe.url, maximumLevel: detalhe.nivelMax }), {
      minimumTerrainLevel: 8, colorToAlpha: Color.BLACK, colorToAlphaThreshold: 0.002,
    }));
    return partes;
  }

  /** O globo aparece liso na hora e ganha o relevo quando os primeiros dados chegam: o servidor pode demorar ou estar fora. */
  relevo(sim: boolean) {
    if (sim === this.querRelevo) return;
    this.querRelevo = sim;
    if (!this.vivo) return;
    const { scene } = this.widget;
    if (!sim) { this.comRelevo = false; scene.terrainProvider = new EllipsoidTerrainProvider(); this.atualizarDetalhe(); scene.requestRender(); return; }
    const meu = this.widget; // um globo refeito começa a própria espera
    const tentar = async () => {
      if (!this.querRelevo || this.comRelevo || meu !== this.widget || meu.isDestroyed()) return;
      const chegou = await relevoDisponivel();
      if (!this.querRelevo || this.comRelevo || meu !== this.widget || meu.isDestroyed()) return;
      if (!chegou) { setTimeout(() => void tentar(), 10_000); return; }
      this.comRelevo = true;
      scene.terrainProvider = criarRelevo();
      this.atualizarDetalhe();
      this.redesenharPorUmTempo();
    };
    void tentar();
  }

  /** Desloca a vista pelo teclado: `frente` e `direita` em passos, na direção em que a tela está virada. */
  andar(frente: number, direita: number) {
    if (!this.vivo) return;
    const { scene, camera } = this.widget;
    camera.cancelFlight();
    this.voo++;
    const altura = camera.positionCartographic.height;
    const angulo = Math.min(0.3, (altura * 0.12) / scene.globe.ellipsoid.maximumRadius);
    const lado = Cartesian3.clone(camera.rightWC);
    const adiante = Cartesian3.normalize(Cartesian3.cross(camera.positionWC, lado, new Cartesian3()), new Cartesian3());
    // Girar em volta do centro da Terra mantém a altura e a inclinação.
    if (frente) camera.rotate(lado, frente * angulo);
    if (direita) camera.rotate(adiante, -direita * angulo);
    scene.requestRender();
  }

  /** Gira (graus) e inclina (graus; positivo levanta o olhar) em volta do centro da tela, na hora. */
  girar(giro: number, inclinar: number) {
    if (!this.vivo) return;
    const { scene, camera, canvas } = this.widget;
    camera.cancelFlight();
    this.voo++;
    const raio = camera.getPickRay(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2));
    const centro = raio && scene.globe.pick(raio, scene);
    let { heading, pitch } = camera;
    if (centro) {
      // Os ângulos valem em relação ao chão do centro da tela. Do alto, os da câmera são outros (a Terra é curva), e
      // somar a eles faria a inclinação parar em poucos graus.
      const local = Matrix4.inverseTransformation(Transforms.eastNorthUpToFixedFrame(centro), new Matrix4());
      const d = Matrix4.multiplyByPointAsVector(local, camera.directionWC, new Cartesian3());
      const c = Matrix4.multiplyByPointAsVector(local, camera.upWC, new Cartesian3());
      pitch = Math.asin(CMath.clamp(d.z, -1, 1));
      // Olhando reto para baixo, o rumo é o do alto da tela.
      heading = Math.abs(d.z) < 0.999 ? Math.atan2(d.x, d.y) : Math.atan2(c.x, c.y);
    }
    const direcao = heading + CMath.toRadians(giro);
    const inclinacao = CMath.clamp(pitch + CMath.toRadians(inclinar), CMath.toRadians(-89.9), CMath.toRadians(-5)); // em -90 o motor perde o rumo
    if (centro) {
      camera.lookAt(centro, new HeadingPitchRange(direcao, inclinacao, Cartesian3.distance(camera.positionWC, centro)));
      camera.lookAtTransform(Matrix4.IDENTITY);
    } else camera.setView({ orientation: { heading: direcao, pitch: inclinacao, roll: 0 } });
    scene.requestRender();
  }

  /** O menu do botão direito pelo teclado, para o ponto do centro da tela. */
  menuNoCentro(antes: Element | null) {
    if (!this.vivo) return;
    const { canvas } = this.widget;
    const r = canvas.getBoundingClientRect(), x = canvas.clientWidth / 2, y = canvas.clientHeight / 2;
    this.pedirMenu({ offsetX: x, offsetY: y, clientX: r.left + x, clientY: r.top + y }, antes);
  }

  zoom(fator: number) {
    if (!this.vivo) return;
    const c = this.widget.camera, alt = c.positionCartographic.height;
    if (fator < 1) c.zoomIn(alt * (1 - fator)); else c.zoomOut(alt * (fator - 1));
    this.widget.scene.requestRender();
  }

  /** Gira e inclina em volta do que está no centro da tela. */
  olhar(direcao: number, inclinacao: number) {
    if (!this.vivo) return;
    const { scene, camera, canvas } = this.widget;
    const raio = camera.getPickRay(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2));
    const centro = raio && scene.globe.pick(raio, scene);
    if (!centro) return;
    camera.flyToBoundingSphere(new BoundingSphere(centro, 1), {
      duration: 0.7,
      offset: new HeadingPitchRange(CMath.toRadians(direcao), CMath.toRadians(inclinacao), Cartesian3.distance(camera.positionWC, centro)),
    });
    scene.requestRender();
  }

  /** Voa até uma vista guardada (posição, rumo e inclinação da câmera). */
  irPara(alvo: Camera) {
    if (!this.vivo) { this.ultimaCamera = alvo; return; }
    this.voo++; // um voo que ainda esperava a altura do chão é deixado de lado
    this.widget.camera.flyTo({
      destination: Cartesian3.fromDegrees(alvo.lon, alvo.lat, alvo.altura),
      orientation: { heading: CMath.toRadians(alvo.direcao), pitch: CMath.toRadians(alvo.inclinacao), roll: 0 },
      duration: 1.6,
    });
    this.widget.scene.requestRender();
  }

  async voarPara(todos: Posicao[]) {
    if (!todos.length || !this.vivo) return;
    const passo = Math.ceil(todos.length / 500); // amostra: basta para enquadrar
    const pontos = todos.filter((_, i) => i % passo === 0);
    const { scene, camera } = this.widget;
    const em = (altura: number) => BoundingSphere.fromPoints(pontos.map(([lon, lat]) => Cartesian3.fromDegrees(lon, lat, altura)));
    const pedido = ++this.voo;
    let esfera = em(0);
    // De perto, mirar no nível do mar deixaria o lugar fora do centro: é preciso saber a altura do chão antes.
    if (this.comRelevo && esfera.radius < 50_000) {
      const c = Cartographic.fromCartesian(esfera.center);
      const altura = await Promise.race([
        alturaDoChao(CMath.toDegrees(c.longitude), CMath.toDegrees(c.latitude)).catch(() => null),
        new Promise<null>((ok) => { setTimeout(() => ok(null), 2000); }),
      ]);
      if (pedido !== this.voo || this.widget.isDestroyed()) return;
      esfera = em(altura ?? scene.globe.getHeight(c) ?? 0);
    }
    camera.flyToBoundingSphere(esfera, {
      duration: 1.6, offset: new HeadingPitchRange(0, CMath.toRadians(-60), esfera.radius < 5 ? 7000 : Math.max(500, esfera.radius * 3)),
    });
    scene.requestRender();
  }

  voarParaArea([oeste, sul, leste, norte]: [number, number, number, number]) {
    if (!this.vivo) return;
    if (oeste > leste || Math.max(leste - oeste, norte - sul) < 0.03) { void this.voarPara([[(oeste + leste) / 2, (sul + norte) / 2]]); return; }
    this.voo++;
    this.widget.camera.flyTo({ destination: Rectangle.fromDegrees(oeste, sul, leste, norte), duration: 1.6 });
    this.widget.scene.requestRender();
  }

  /** Só recria no globo os lugares que mudaram. `ocultos` são os que estão em pastas desmarcadas. */
  lugares(todos: Lugar[], ocultos: ReadonlySet<string>) {
    this.listaDeLugares = todos;
    if (!this.vivo) { this.ocultos = ocultos; return; }
    const { entities } = this.widget;
    const lista = aposFalha(todos, this.falhas - 1);
    const novos = new Map(lista.map((l) => [l.id, l]));
    const vertices = lista.reduce((s, l) => (simplificavel(l) ? s + contarVertices(l) : s), 0);
    const pesado = vertices > LIMITE_PESADO || this.falhas > 0;
    entities.suspendEvents();
    for (const [id, l] of this.desenhados) {
      const novo = novos.get(id);
      const trocaDeModo = pesado !== this.pesado && simplificavel(l);
      if (novo === l && !trocaDeModo) continue;
      // Marcar ou desmarcar não recria o desenho: com milhares de lugares, isso travaria a tela.
      if (novo && !trocaDeModo && mesmoDesenho(l, novo)) { this.desenhados.set(id, novo); continue; }
      entities.removeById(id); this.desenhados.delete(id); this.comNome.delete(id); this.detalhes.delete(id);
    }
    this.pesado = pesado;
    this.ocultos = ocultos;
    this.ajustarProfundidade();
    const muitos = lista.length > MUITOS;
    if (muitos !== this.muitos) { this.muitos = muitos; for (const l of this.desenhados.values()) this.nomear(l, !muitos); }
    this.aMostrar = [];
    for (const l of this.desenhados.values()) {
      const e = entities.getById(l.id)!;
      if (!l.visivel || ocultos.has(l.id)) e.show = false; else if (!e.show) this.aMostrar.push(l.id);
    }
    this.fila = lista.filter((l) => !this.desenhados.has(l.id));
    entities.resumeEvents();
    let primeiros = MUITOS;
    if (pesado) {
      const planos = this.planejarDetalhes(lista);
      this.redesenharDetalhes(planos);
      // Os contornos soltos do chão entram todos de uma vez: aos poucos, o motor remontaria o conjunto a cada quadro.
      const soltos = this.fila.filter((l) => planos.get(l.id)?.chao === false);
      if (soltos.length) {
        const ja = new Set(soltos);
        this.fila = [...soltos, ...this.fila.filter((l) => !ja.has(l))];
        primeiros += soltos.length;
      }
      this.detalhes = planos;
    } else this.detalhes.clear();
    this.desenharFila(primeiros);
    this.mostrarFila(MUITOS);
  }

  /** Com prédios, o chão precisa esconder o que fica embaixo dele; sem eles, nada muda no desenho. */
  private ajustarProfundidade() {
    // De longe, um projeto pesado desenha contornos soltos, na altura zero: o relevo os esconderia.
    const longe = this.pesado && (this.falhas > 0 || this.widget.camera.positionCartographic.height > PERTO);
    this.widget.scene.globe.depthTestAgainstTerrain = !longe && this.listaDeLugares.some((l) => l.altura !== undefined);
  }

  /** Metros da câmera ao ponto mais próximo do retângulo que envolve o lugar. */
  private distancia(pontos: Posicao[]): number {
    let a = this.areas.get(pontos);
    if (!a) {
      a = [180, 90, -180, -90];
      for (const [lon, lat] of pontos) { a[0] = Math.min(a[0], lon); a[1] = Math.min(a[1], lat); a[2] = Math.max(a[2], lon); a[3] = Math.max(a[3], lat); }
      this.areas.set(pontos, a);
    }
    const camera = this.widget.camera, c = camera.positionCartographic;
    const lon = CMath.clamp(CMath.toDegrees(c.longitude), a[0], a[2]), lat = CMath.clamp(CMath.toDegrees(c.latitude), a[1], a[3]);
    return Cartesian3.distance(camera.positionWC, Cartesian3.fromDegrees(lon, lat));
  }

  private anel(pontos: Posicao[], nivel: number, fechado: boolean): Posicao[] {
    let niveis = this.simplificados.get(pontos);
    if (!niveis) this.simplificados.set(pontos, niveis = []);
    return niveis[nivel] ??= simplificar(pontos, TOLERANCIAS[nivel], fechado);
  }

  /** O detalhe que cada linha e polígono deve ter com a câmera onde está. */
  private planejarDetalhes(lista: Lugar[]) {
    const { camera, canvas } = this.widget;
    // Graus no chão de um pixel, por metro de distância: com o nível a mais do orçamento, o erro fica em até dois.
    const porMetro = (2 * Math.tan(((camera.frustum as PerspectiveFrustum).fovy ?? 1) / 2)) / Math.max(1, canvas.clientHeight) / 111_320;
    const folga = this.falhas ? 4 : 1;
    const predios = lista.some((l) => l.altura !== undefined);
    const vista = camera.computeViewRectangle();
    const retangulo = new Rectangle();
    const distancias = new Map<string, number>();
    const itens = lista.filter(simplificavel).map((l) => {
      const visto = l.visivel && !this.ocultos.has(l.id);
      const distancia = this.distancia(l.pontos);
      distancias.set(l.id, distancia);
      const naVista = visto && (!vista || !!Rectangle.intersection(vista, Rectangle.fromDegrees(...this.areas.get(l.pontos)!, retangulo)));
      return {
        // Sem retângulo de vista (o globo inteiro na tela), tudo conta como visto.
        id: l.id, distancia: visto ? distancia : Infinity, naVista,
        // Fora da vista o erro pode ser oito vezes maior: o detalhe volta quando a câmera parar sobre o lugar.
        nivel: visto ? nivelPara(distancia * porMetro * folga * (naVista ? 1 : 8)) : NIVEL_MAXIMO,
        vertices: (n: number) => (visto ? this.anel(l.pontos, n, l.tipo === 'poligono').length + (l.furos ?? []).reduce((s, f) => s + this.anel(f, n, true).length, 0) : 0),
      };
    });
    // Sem relevo nem prédios, o chão é a altura zero: nada precisa ser preso a ele, que é o que mais pesa.
    const prender = !this.falhas && (this.comRelevo || predios);
    return new Map([...planejar(itens)].map(([id, nivel]) => [id, { nivel, chao: prender && distancias.get(id)! < PERTO }]));
  }

  /** Troca o traçado dos que já estão no globo e mudaram de detalhe. */
  private redesenharDetalhes(novos: Map<string, { nivel: number; chao: boolean }>) {
    const { entities } = this.widget;
    entities.suspendEvents();
    let mudou = false;
    for (const [id, d] of novos) {
      const l = this.desenhados.get(id), antes = this.detalhes.get(id);
      if (!l || (antes && antes.nivel === d.nivel && antes.chao === d.chao)) continue;
      const e = entities.getById(id)!;
      this.detalhes.set(id, d);
      const o = this.entidade(l);
      e.polyline = o.polyline ? new PolylineGraphics(o.polyline as PolylineGraphics.ConstructorOptions) : undefined;
      e.polygon = o.polygon ? new PolygonGraphics(o.polygon as PolygonGraphics.ConstructorOptions) : undefined;
      mudou = true;
    }
    entities.resumeEvents();
    if (mudou) this.redesenharPorUmTempo();
  }

  /** A câmera parou ou o chão mudou: de perto o contorno ganha detalhe, de longe perde. */
  private atualizarDetalhe() {
    if (!this.pesado || !this.vivo) return;
    this.ajustarProfundidade();
    const planos = this.planejarDetalhes([...this.desenhados.values(), ...this.fila]);
    this.redesenharDetalhes(planos);
    this.detalhes = planos;
  }

  /** Voltar a mostrar custa o mesmo que desenhar: com muitos lugares, também é aos poucos. */
  private mostrarFila(quantos: number) {
    cancelAnimationFrame(this.quadroMostrar);
    if (!this.vivo || !this.aMostrar.length) return;
    const { entities } = this.widget;
    entities.suspendEvents();
    for (const id of this.aMostrar.splice(0, quantos)) { const e = entities.getById(id); if (e) e.show = true; }
    entities.resumeEvents();
    this.redesenharPorUmTempo();
    if (this.aMostrar.length) this.quadroMostrar = requestAnimationFrame(() => this.mostrarFila(100));
    else this.nomearVisiveis();
  }

  /** Muitos lugares entram aos poucos: achar a altura do chão de todos no mesmo quadro travaria a tela. */
  private desenharFila(quantos: number) {
    if (!this.vivo) return;
    const { entities } = this.widget;
    entities.suspendEvents();
    for (const l of this.fila.splice(0, quantos)) {
      entities.add(this.entidade(l)).show = l.visivel && !this.ocultos.has(l.id);
      this.desenhados.set(l.id, l);
      if (!this.muitos) this.nomear(l, true);
    }
    entities.resumeEvents();
    this.redesenharPorUmTempo();
    cancelAnimationFrame(this.quadroFila);
    if (this.fila.length) this.quadroFila = requestAnimationFrame(() => this.desenharFila(100));
    else this.nomearVisiveis();
  }

  /** Com muitos lugares, só mostra nomes quando poucos deles estão à vista. */
  private nomearVisiveis() {
    if (!this.muitos || this.fila.length) return;
    const vista = this.widget.camera.computeViewRectangle();
    const perto = new Set<string>();
    if (vista) for (const l of this.desenhados.values()) {
      if (l.tipo !== 'ponto' || !l.visivel || this.ocultos.has(l.id)) continue;
      if (Rectangle.contains(vista, Cartographic.fromDegrees(...l.pontos[0]))) perto.add(l.id);
      if (perto.size > 150) { perto.clear(); break; }
    }
    for (const id of [...this.comNome]) if (!perto.has(id)) this.nomear(this.desenhados.get(id)!, false);
    for (const id of perto) if (!this.comNome.has(id)) this.nomear(this.desenhados.get(id)!, true);
    this.redesenharPorUmTempo();
  }

  private nomear(l: Lugar, sim: boolean) {
    const e = this.widget.entities.getById(l.id);
    if (!e || l.tipo !== 'ponto') return;
    if (sim) this.comNome.add(l.id); else this.comNome.delete(l.id);
    e.label = sim ? new LabelGraphics({
      text: l.nome, font: `600 ${Math.round(15 * this.escala)}px "Segoe UI", sans-serif`, style: LabelStyle.FILL_AND_OUTLINE, fillColor: Color.fromCssColorString('#FFF3DC'),
      outlineColor: Color.fromCssColorString('#2B0F3A'), outlineWidth: 4, pixelOffset: new Cartesian2(0, 6), verticalOrigin: VerticalOrigin.TOP,
      heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: SEMPRE_A_FRENTE,
    }) : undefined;
  }

  /** Ícones e linhas ficam prontos alguns quadros depois: sem isto, só apareceriam no próximo movimento. */
  private redesenharPorUmTempo() {
    const fim = performance.now() + 600;
    const passo = () => {
      if (this.widget.isDestroyed()) return;
      this.widget.scene.requestRender();
      if (performance.now() < fim) requestAnimationFrame(passo);
    };
    passo();
  }

  private entidade(l: Lugar): Entity.ConstructorOptions {
    const cor = Color.fromCssColorString(l.cor);
    const cartesianas = (p: Posicao[]) => p.map(([lon, lat]) => Cartesian3.fromDegrees(lon, lat));
    const comum = { id: l.id };
    if (l.tipo === 'ponto') return {
      ...comum, position: Cartesian3.fromDegrees(...l.pontos[0]),
      billboard: {
        image: alfinete(l.cor, l.icone), scale: 0.5, verticalOrigin: VerticalOrigin.BOTTOM,
        heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: SEMPRE_A_FRENTE,
      },
    };
    const fechado = l.tipo === 'poligono';
    const detalhe = l.altura === undefined ? this.detalhes.get(l.id) : undefined;
    const reduzir = (p: Posicao[], anel: boolean) => semAntipodas(detalhe ? this.anel(p, detalhe.nivel, anel) : p, anel);
    const pontos = reduzir(l.pontos, fechado);
    const linha = cartesianas(fechado ? [...pontos, pontos[0]] : pontos);
    const chao = detalhe?.chao ?? true;
    const contorno = { polyline: { positions: linha, width: 4, material: cor, clampToGround: chao } };
    if (l.tipo !== 'poligono') return { ...comum, ...contorno };
    const hierarquia = new PolygonHierarchy(cartesianas(pontos), l.furos?.map((f) => new PolygonHierarchy(cartesianas(reduzir(f, true)))));
    if (l.altura === undefined) return { ...comum, ...contorno, polygon: { hierarchy: hierarquia, material: cor.withAlpha(0.35), ...(!chao && { height: 0 }) } };
    // Prédio: o topo fica na altura dada acima do terreno e as paredes descem até o chão, mesmo em encosta.
    return {
      ...comum, polygon: {
        hierarchy: hierarquia, material: cor.withAlpha(0.85), outline: true, outlineColor: cor.darken(0.5, new Color()),
        height: l.altura, heightReference: HeightReference.RELATIVE_TO_GROUND,
        extrudedHeight: 0, extrudedHeightReference: HeightReference.CLAMP_TO_GROUND,
      },
    };
  }

  /** Mostra o desenho em andamento; com `null`, volta ao modo normal. */
  rascunho(pontos: Posicao[] | null, fechado = false) {
    this.tracado = [pontos, fechado];
    if (!this.vivo) return;
    const { entities, scene, canvas } = this.widget;
    for (const e of this.temporarios) entities.remove(e);
    this.temporarios = [];
    this.desenhando = pontos !== null;
    canvas.style.cursor = pontos ? 'crosshair' : '';
    if (pontos?.length) {
      const noChao = ([lon, lat]: Posicao) => Cartesian3.fromDegrees(lon, lat, scene.globe.getHeight(Cartographic.fromDegrees(lon, lat)) ?? 0);
      const pos = pontos.map(noChao);
      const cor = Color.fromCssColorString('#FFB915');
      for (const position of pos) this.temporarios.push(entities.add({
        position, point: { pixelSize: 10, color: cor, outlineColor: Color.fromCssColorString('#2B0F3A'), outlineWidth: 2, disableDepthTestDistance: SEMPRE_A_FRENTE },
      }));
      const linha = semAntipodas(pontos, fechado && pontos.length > 2).map(noChao);
      if (pos.length > 1) this.temporarios.push(entities.add({
        polyline: { positions: fechado && pos.length > 2 ? [...linha, linha[0]] : linha, width: 4, material: cor, clampToGround: true },
      }));
    }
    scene.requestRender();
  }

  /** Foto da vista, com as fontes dos mapas escritas: a atribuição acompanha a imagem. */
  async imagem(creditos: string): Promise<ArrayBuffer> {
    if (!this.vivo) throw new Error('O globo não está disponível agora, então não há imagem para salvar. Feche e abra o projeto.');
    const { scene, canvas } = this.widget;
    scene.requestRender(); // parado, o globo não redesenha e a foto sairia em branco
    scene.render();
    const saida = document.createElement('canvas');
    saida.width = canvas.width; saida.height = canvas.height;
    const g = saida.getContext('2d')!;
    g.drawImage(canvas, 0, 0);
    if (creditos) {
      const t = Math.max(12, Math.round(canvas.height / 60));
      g.font = `${t}px "Segoe UI", sans-serif`;
      g.fillStyle = 'rgb(43 15 58 / .8)'; g.fillRect(0, saida.height - t * 2, saida.width, t * 2);
      g.fillStyle = '#FFF3DC'; g.fillText(creditos, t, saida.height - t * 0.65, saida.width - t * 2);
    }
    const blob = await new Promise<Blob | null>((r) => saida.toBlob(r, 'image/png'));
    if (!blob) throw new Error('Não foi possível gerar a imagem.');
    return blob.arrayBuffer();
  }

  destruir() {
    this.destruido = true;
    this.vivo = false;
    clearTimeout(this.relogioEstavel);
    this.desmontar();
  }
}
