"""Arma servidor/pool.js: los codigos que el servidor vende SOLO cuando alguien paga con Stripe.

    NL_MAESTRA=... python servidor/generar_pool.py          (NL_POOL_N=1000 por default)

pool.js NO se sube a git: se arma al subir el servidor (con el secreto NL_MAESTRA de GitHub) y va dentro del worker.
Cada codigo sale de la maestra y su numero (HMAC-SHA256(maestra, "NL-POOL|<num>") -> 12 letras del alfabeto), asi
que no hay que guardar los codigos en ningun lado: el servidor lo vuelve a sacar cuando lo vende. pool.js solo lleva,
por numero, la huella rapida (la del servidor) y la huella lenta (la de la app); con ellas no se puede sacar el codigo.
Sin NL_MAESTRA sale vacio y los pagos con tarjeta quedan apagados.
"""
import hashlib
import hmac
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, "..", "app"))
from clw import licencia  # noqa: E402
from clw.licencias_validas import HUELLAS  # noqa: E402

DESDE = 1001
SAL_RAPIDA = b"NO-LIMIT-SRV-1"
VUELTAS_RAPIDA = 2000


def codigo(maestra, num):
    d = hmac.new(maestra.encode("utf-8"), f"NL-POOL|{num}".encode("ascii"), hashlib.sha256).digest()
    return "".join(licencia.ALFABETO[b & 31] for b in d[:licencia.LARGO])


def _fila(args):
    maestra, num = args
    c = codigo(maestra, num)
    rap = hashlib.pbkdf2_hmac("sha256", c.encode("ascii"), SAL_RAPIDA, VUELTAS_RAPIDA).hex()
    lenta = hashlib.pbkdf2_hmac("sha256", c.encode("ascii"), licencia.SAL, licencia.VUELTAS).hex()
    return num, rap, lenta


def main():
    maestra = os.environ.get("NL_MAESTRA", "")
    n = int(os.environ.get("NL_POOL_N", "1000")) if maestra else 0
    filas = {}
    if n:
        with ProcessPoolExecutor() as ex:
            for num, rap, lenta in ex.map(_fila, [(maestra, k) for k in range(DESDE, DESDE + n)], chunksize=16):
                if lenta in HUELLAS:
                    raise SystemExit(f"el codigo #{num} choca con uno de la app: cambia la maestra")
                filas[num] = [rap, lenta]
    salida = os.path.join(AQUI, "pool.js")
    with open(salida, "w", encoding="utf-8") as f:
        f.write("// Generado por generar_pool.py (NO se sube a git): numero -> [huella rapida, huella de la app].\n")
        f.write(f"export const POOL_DESDE = {DESDE};\n")
        f.write(f"export const POOL_N = {n};\n")
        f.write("export const POOL = " + json.dumps({str(k): v for k, v in filas.items()}, separators=(",", ":")) + ";\n")
    print(f"pool: {n} codigos ({DESDE} a {DESDE + n - 1}) -> {salida}" if n else "pool: vacio (sin NL_MAESTRA: pagos apagados)")


if __name__ == "__main__":
    main()
