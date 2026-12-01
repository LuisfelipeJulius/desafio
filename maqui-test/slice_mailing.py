"""Recorta las piezas de un preview plano de email (piloto de Maqui, sin IA).

Uso:  python3 slice_mailing.py PREVIEW.jpg CARPETA_SALIDA [cajas.json]

Las cajas están en coordenadas de un preview de 844 px de ancho (la vista reducida del
JPG de EM-0001). El script escala a la resolución real del archivo, así que sirve para
cualquier preview con el MISMO diseño. Para otro diseño, pasa un cajas.json propio con
el formato {"nombre": [x0, y0, x1, y1], ...} (mismo sistema de 844 px de ancho).
Las imágenes salen a 1200 px de ancho (2x de un email de 600 px).
"""
import json, sys
from PIL import Image

CAJAS = {  # nombre: (x0, y0, x1, y1) en coordenadas de 844 px de ancho
    'hero': (0, 0, 844, 772),
    'logo-nutriss': (90, 1175, 245, 1255),
    'logo-ringo': (318, 1185, 485, 1245),
    'logo-mirringo': (538, 1185, 778, 1245),
    'wave': (0, 1462, 844, 1535),
    'ico-yt': (362, 1842, 402, 1880),
    'ico-fb': (412, 1842, 440, 1880),
    'ico-ig': (452, 1842, 486, 1880),
}
ICONOS = {'ico-yt', 'ico-fb', 'ico-ig'}  # claros sobre fondo azul -> PNG blanco con alfa


def main(src, out, cajas):
    im = Image.open(src).convert('RGB')
    s = im.width / 844          # coordenadas de 844 px -> píxeles reales
    k = 1200 / im.width         # píxeles reales -> 1200 px de ancho
    for nombre, (x0, y0, x1, y1) in cajas.items():
        c = im.crop((int(x0 * s), int(y0 * s), int(x1 * s), int(y1 * s)))
        c = c.resize((round(c.width * k), round(c.height * k)), Image.LANCZOS)
        if nombre in ICONOS:
            a = c.convert('L').point(lambda v: 0 if v < 150 else min(255, (v - 150) * 3))
            w = Image.new('RGBA', c.size, (255, 255, 255, 0)); w.putalpha(a)
            ruta = f'{out}/{nombre}.png'; w.save(ruta, 'PNG', optimize=True)
        else:
            ruta = f'{out}/{nombre}.jpg'
            c.save(ruta, 'JPEG', quality=82, optimize=True, progressive=True)
        print(ruta, c.size)


if __name__ == '__main__':
    cajas = CAJAS
    if len(sys.argv) > 3:
        cajas = {k: tuple(v) for k, v in json.load(open(sys.argv[3])).items()}
    main(sys.argv[1], sys.argv[2], cajas)
