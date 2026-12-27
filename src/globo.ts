import {
  BoundingSphere, Cartesian2, Cartesian3, Cartographic, CesiumWidget, Color, Credit, CreditDisplay, EllipsoidTerrainProvider, Entity,
  HeadingPitchRange, HeightReference, ImageryLayer, LabelGraphics, LabelStyle, Math as CMath, PolygonHierarchy, Rectangle, ScreenSpaceEventHandler, ScreenSpaceEventType,
  UrlTemplateImageryProvider, VerticalOrigin,
} from 'cesium';
import { creditoDe, doCatalogo } from './comum/catalogo';
import { semAntipodas } from './comum/medidas';
import type { Camera, Lugar, Mapa, Posicao } from './comum/projeto';
import { alturaDoChao, criarRelevo, relevoDisponivel } from './relevo';

// Não usamos o serviço Cesium ion, então o crédito é só para o motor.
CreditDisplay.cesiumCredit = new Credit('CesiumJS', true);

export interface Ponto { lat: number; lon: number; elevacao: number | null }
interface Avisos {
  camera(c: Camera): void; vista(altura: number, direcao: number, lat: number): void; ponteiro(p: Ponto | null): void; falhaNoMapa(id: string): void;
  desenho(p: Posicao): void; fimDoDesenho(): void; lugar(id: string): void;
}

// Até esta distância (m), marcadores não são cortados pelo relevo; além dela, o globo esconde os do outro lado.
const SEMPRE_A_FRENTE = 1_200_000;

const alfinetes = new Map<string, HTMLCanvasElement>();
function alfinete(cor: string) {
  let c = alfinetes.get(cor);
  if (!c) {
    c = Object.assign(document.createElement('canvas'), { width: 60, height: 80 });
    const g = c.getContext('2d')!;
    g.lineWidth = 5; g.strokeStyle = '#2B0F3A'; g.fillStyle = cor;
    g.beginPath(); g.arc(30, 29, 25, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(30, 77); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#FFF3DC'; g.beginPath(); g.arc(30, 29, 10, 0, 7); g.fill();
    alfinetes.set(cor, c);
  }
  return c;
}

/** Único lugar que conhece o CesiumJS: o resto do programa fala com esta classe. */
const MUITOS = 300;

export class GloboVivo {
  private widget: CesiumWidget;
  private entrada: ScreenSpaceEventHandler;
  private camadas = new Map<string, { chave: string; partes: ImageryLayer[] }>();
  private comRelevo = false;
  private querRelevo = false;
  private quadro = 0;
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

  constructor(alvo: HTMLElement, inicial: Camera, private avisos: Avisos) {
    this.widget = new CesiumWidget(alvo, {
      baseLayer: false, requestRenderMode: true, maximumRenderTimeChange: Infinity, msaaSamples: 4,
    });
    const { scene, camera } = this.widget;
    scene.globe.baseColor = Color.fromCssColorString('#3b1c4c');
    camera.setView({
      destination: Cartesian3.fromDegrees(inicial.lon, inicial.lat, inicial.altura),
      orientation: { heading: CMath.toRadians(inicial.direcao), pitch: CMath.toRadians(inicial.inclinacao), roll: 0 },
    });
    camera.percentageChanged = 0.01;
    const vista = () => avisos.vista(camera.positionCartographic.height, CMath.toDegrees(camera.heading), CMath.toDegrees(camera.positionCartographic.latitude));
    camera.changed.addEventListener(vista);
    camera.moveEnd.addEventListener(() => {
      vista();
      avisos.camera(this.camera());
    });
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
    // Com o mouse parado, o lugar sob ele muda quando a câmera anda ou o relevo termina de carregar.
    camera.moveEnd.addEventListener(() => { this.atualizarPonteiro(); this.nomearVisiveis(); });
    scene.globe.tileLoadProgressEvent.addEventListener((faltam: number) => { if (faltam === 0) this.atualizarPonteiro(); });
  }

  camera(): Camera {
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
    const lugar = raio && scene.globe.pick(raio, scene);
    if (!lugar) return null;
    const g = scene.globe.ellipsoid.cartesianToCartographic(lugar);
    const h = this.comRelevo ? scene.globe.getHeight(g) : undefined;
    return { lat: CMath.toDegrees(g.latitude), lon: CMath.toDegrees(g.longitude), elevacao: h ?? null };
  }

  /** O primeiro mapa da lista fica por cima. Mapas que não mudaram são reaproveitados. */
  mapas(lista: Mapa[]) {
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
      url: m.url.replaceAll('{-y}', '{reverseY}'), maximumLevel: m.nivelMax,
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
    const { scene } = this.widget;
    if (!sim) { this.comRelevo = false; scene.terrainProvider = new EllipsoidTerrainProvider(); scene.requestRender(); return; }
    const tentar = async () => {
      if (!this.querRelevo || this.comRelevo || this.widget.isDestroyed()) return;
      const chegou = await relevoDisponivel();
      if (!this.querRelevo || this.comRelevo || this.widget.isDestroyed()) return;
      if (!chegou) { setTimeout(() => void tentar(), 10_000); return; }
      this.comRelevo = true;
      scene.terrainProvider = criarRelevo();
      this.redesenharPorUmTempo();
    };
    void tentar();
  }

  zoom(fator: number) {
    const c = this.widget.camera, alt = c.positionCartographic.height;
    if (fator < 1) c.zoomIn(alt * (1 - fator)); else c.zoomOut(alt * (fator - 1));
    this.widget.scene.requestRender();
  }

  /** Gira e inclina em volta do que está no centro da tela. */
  olhar(direcao: number, inclinacao: number) {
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

  async voarPara(todos: Posicao[]) {
    if (!todos.length) return;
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
    if (oeste > leste || Math.max(leste - oeste, norte - sul) < 0.03) { void this.voarPara([[(oeste + leste) / 2, (sul + norte) / 2]]); return; }
    this.voo++;
    this.widget.camera.flyTo({ destination: Rectangle.fromDegrees(oeste, sul, leste, norte), duration: 1.6 });
    this.widget.scene.requestRender();
  }

  /** Só recria no globo os lugares que mudaram. `ocultos` são os que estão em pastas desmarcadas. */
  lugares(lista: Lugar[], ocultos: ReadonlySet<string>) {
    const { entities } = this.widget;
    const novos = new Map(lista.map((l) => [l.id, l]));
    // Com prédios, o chão precisa esconder o que fica embaixo dele; sem eles, nada muda no desenho.
    this.widget.scene.globe.depthTestAgainstTerrain = lista.some((l) => l.altura !== undefined);
    entities.suspendEvents();
    for (const [id, l] of this.desenhados) if (novos.get(id) !== l) { entities.removeById(id); this.desenhados.delete(id); this.comNome.delete(id); }
    this.ocultos = ocultos;
    const muitos = lista.length > MUITOS;
    if (muitos !== this.muitos) { this.muitos = muitos; for (const l of this.desenhados.values()) this.nomear(l, !muitos); }
    for (const l of this.desenhados.values()) entities.getById(l.id)!.show = l.visivel && !ocultos.has(l.id);
    this.fila = lista.filter((l) => !this.desenhados.has(l.id));
    entities.resumeEvents();
    this.desenharFila(MUITOS);
  }

  /** Muitos lugares entram aos poucos: achar a altura do chão de todos no mesmo quadro travaria a tela. */
  private desenharFila(quantos: number) {
    if (this.widget.isDestroyed()) return;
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
      text: l.nome, font: '600 15px "Segoe UI", sans-serif', style: LabelStyle.FILL_AND_OUTLINE, fillColor: Color.fromCssColorString('#FFF3DC'),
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
        image: alfinete(l.cor), scale: 0.5, verticalOrigin: VerticalOrigin.BOTTOM,
        heightReference: HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: SEMPRE_A_FRENTE,
      },
    };
    const fechado = l.tipo === 'poligono';
    const pontos = semAntipodas(l.pontos, fechado);
    const linha = cartesianas(fechado ? [...pontos, pontos[0]] : pontos);
    const contorno = { polyline: { positions: linha, width: 4, material: cor, clampToGround: true } };
    if (l.tipo !== 'poligono') return { ...comum, ...contorno };
    const hierarquia = new PolygonHierarchy(cartesianas(pontos), l.furos?.map((f) => new PolygonHierarchy(cartesianas(semAntipodas(f, true)))));
    if (l.altura === undefined) return { ...comum, ...contorno, polygon: { hierarchy: hierarquia, material: cor.withAlpha(0.35) } };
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
    cancelAnimationFrame(this.quadro);
    this.entrada.destroy();
    this.widget.destroy();
  }
}
