"""Gera as amostras de teste/vetores.test.ts com ferramentas independentes do leitor do GloboLivre:
GDAL (pelo pyogrio), pyshp e PROJ (pyproj, base EPSG). Os dados são inventados.
Uso: pip install pyproj pyogrio shapely numpy pyshp && python gerar.py
"""
import json, os, struct, zipfile, io
import numpy as np, pyproj, shapefile, shapely
from pyogrio.raw import write
from pyproj import CRS, Transformer

aqui = os.path.dirname(os.path.abspath(__file__))
os.chdir(aqui)
for velho in os.listdir('.'):
    if velho != os.path.basename(__file__): os.remove(velho)
ref = {'projecoes': []}

# ---------- conversão: um ponto por sistema, com o esperado calculado pelo PROJ (SIRGAS 2000)
CASOS = {4618: (-46.5, -23.25), 5527: (-46.5, -23.25), 4225: (-46.5, -23.25), 31983: (333333.3, 7394444.4), 31978: (600000, 9000000),
         31972: (600000, 500000), 29193: (333333.3, 7394444.4), 29188: (650000, 9150000), 5533: (333333.3, 7394444.4),
         22523: (333333.3, 7394444.4), 22521: (450000, 8200000), 32723: (333333.3, 7394444.4), 32622: (500000, 300000),
         5880: (5700000, 7500000), 29101: (5700000, 7500000), 5530: (5700000, 7500000), 5641: (4700000, 7500000),
         10857: (5700000, 8900000), 3857: (-5178000, -2700000)}
def codigo(c):
    for drv, ext in (('MapInfo File', 'mif'), ('ESRI Shapefile', 'shp')):
        f = f'_tmp.{ext}'
        write(f, geometry=shapely.to_wkb(np.array([shapely.Point(0, 0) if c.is_geographic else shapely.Point(500000, 7000000)], dtype=object)),
              field_data=[np.array([1])], fields=['a'], geometry_type='Point', crs=c.to_wkt(), driver=drv)
        if ext == 'mif':
            cs = [l[len('CoordSys '):] for l in open(f, encoding='latin1').read().splitlines() if l.startswith('CoordSys')][0]
        else:
            prj = open('_tmp.prj').read()
    for x in os.listdir('.'):
        if x.startswith('_tmp.'): os.remove(x)
    return cs, prj

for epsg, (x, y) in CASOS.items():
    c = CRS.from_epsg(epsg)
    lon, lat = Transformer.from_crs(c, 4674, always_xy=True).transform(x, y)
    cs, prj = codigo(c)
    sem_autoridade = c.to_wkt('WKT1_GDAL')
    import re
    sem_autoridade = re.sub(r',AUTHORITY\["[^"]*","[^"]*"\]|,EXTENSION\["[^"]*","[^"]*"\]', '', sem_autoridade)
    ref['projecoes'].append({'epsg': epsg, 'x': x, 'y': y, 'lon': lon, 'lat': lat, 'coordsys': cs, 'prj': prj, 'wkt': sem_autoridade})

def ll(epsg, pontos):
    t = Transformer.from_crs(epsg, 4674, always_xy=True)
    return [list(t.transform(x, y)) for x, y in pontos]

# ---------- Shapefile e MIF gravados pelo GDAL
def gravar(nome, geoms, campos, tipo, epsg, drv='ESRI Shapefile', **kw):
    write(nome, geometry=shapely.to_wkb(np.array(geoms, dtype=object)), field_data=[np.array(v) for v in campos.values()],
          fields=list(campos), geometry_type=tipo, crs=CRS.from_epsg(epsg).to_wkt(), driver=drv, **kw)

X, Y = 333000, 7394000
def q(dx, dy, lado): return [(X + dx, Y + dy), (X + dx + lado, Y + dy), (X + dx + lado, Y + dy + lado), (X + dx, Y + dy + lado), (X + dx, Y + dy)]
furado = shapely.Polygon(q(0, 0, 100), [q(20, 20, 30)[::-1]])
duplo = shapely.MultiPolygon([shapely.Polygon(q(200, 0, 50)), shapely.Polygon(q(300, 0, 50))])
ref['predios'] = {'externo': ll(29193, q(0, 0, 100)[:-1]), 'furo': ll(29193, q(20, 20, 30)[:-1]), 'segundo': ll(29193, q(300, 0, 50)[:-1])}
campos = {'nome': ['Torre São João', 'Galpões'], 'altura': [42.5, 0.0], 'pisos': np.array([12, 1], dtype=np.int32)}
gravar('predios.shp', [furado, duplo], campos, 'MultiPolygon', 29193, encoding='UTF-8')
gravar('ruas.shp', [shapely.LineString([(X, Y, 5), (X + 100, Y + 50, 6)]), shapely.MultiLineString([[(X, Y, 1), (X + 10, Y, 1)], [(X + 20, Y, 1), (X + 30, Y, 1)]])],
       {'NM_RUA': ['Rua A', 'Rua B']}, 'MultiLineString Z', 31983, encoding='CP1252')
ref['ruas'] = ll(31983, [(X, Y), (X + 100, Y + 50)])

pts = [(X, Y), (X + 250, Y + 130)]
for nome, epsg in (('sad69', 29193), ('corrego', 22523)):
    gravar(f'{nome}.mif', [shapely.Point(*pts[0]), shapely.Point(*pts[1])], {'Nome': ['Ação, "um"', 'dois']}, 'Point', epsg, drv='MapInfo File', encoding='CP1252')
    ref[nome] = ll(epsg, pts)
gravar('areas.mif', [furado, duplo], {'nome': ['com furo', 'duas partes'], 'height': [10.0, 7.5]}, 'Unknown', 29193, drv='MapInfo File', encoding='UTF-8')

# ---------- pyshp: cp850 declarado só no cabeçalho do DBF, Z e M, multiponto e linha apagada, sem .prj
w = shapefile.Writer('antigo', shapeType=shapefile.POINTM, encoding='cp850')
w.field('NOME', 'C', 30); w.field('QUANDO', 'D'); w.field('VAZIO', 'N', 8, 2)
w.pointm(-46.5, -23.5, 9); w.record('Praça Sé', '20261226', None)
w.pointm(-46.6, -23.6, 8); w.record('apagado', None, None)
w.pointm(-46.7, -23.7, 7); w.record('Água Ímpar', None, 1.5)
w.close()
dbf = bytearray(open('antigo.dbf', 'rb').read())
dbf[29] = 0x02  # página de código 850
inicio, tamanho = struct.unpack_from('<HH', dbf, 8)
dbf[inicio + tamanho] = ord('*')
open('antigo.dbf', 'wb').write(dbf)

w = shapefile.Writer('postes', shapeType=shapefile.MULTIPOINTZ)
w.field('id', 'N', 6)
w.multipointz([[-46.1, -23.1, 700, 0], [-46.2, -23.2, 701, 0]]); w.record(7)
w.close()

# ---------- um .zip com dois conjuntos (um em subpasta, extensões em maiúsculas)
with zipfile.ZipFile('dois.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for e in ('shp', 'shx', 'dbf', 'prj', 'cpg'):
        z.write(f'predios.{e}', f'predios.{e}')
        z.write(f'ruas.{e}', f'vias/RUAS.{e.upper()}')

# ---------- GeoPackage gravado pelo GDAL: duas tabelas, cada uma no seu sistema
if os.path.exists('cidade.gpkg'): os.remove('cidade.gpkg')
gravar('cidade.gpkg', [furado, duplo], {'nome': ['A', 'B'], 'height': [15.0, 2000.0]}, 'MultiPolygon', 29193, drv='GPKG', layer='predios', dataset_options={'VERSION': '1.2'})
gravar('cidade.gpkg', [shapely.MultiPoint([(-46.5, -23.25, 3), (-46.4, -23.15, 4)])], {'nome': ['marcos']}, 'MultiPoint Z', 4618, drv='GPKG', layer='marcos', append=False)
ref['marcos'] = ll(4618, [(-46.5, -23.25), (-46.4, -23.15)])

json.dump(ref, open('referencia.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
