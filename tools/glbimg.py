# glbimg.py get <glb> <out.jpg>  |  glbimg.py put <glb> <new.jpg> <out.glb>
import json, struct, sys
def load(p):
    b = open(p, "rb").read(); jl = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + jl]); bo = 20 + jl; bl = struct.unpack_from("<I", b, bo)[0]
    return j, bytearray(b[bo + 8:bo + 8 + bl])
def save(p, j, binb):
    while len(binb) % 4: binb += b"\0"
    js = json.dumps(j, separators=(",", ":")).encode()
    while len(js) % 4: js += b" "
    j["buffers"][0]["byteLength"] = len(binb)
    js = json.dumps(j, separators=(",", ":")).encode()
    while len(js) % 4: js += b" "
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(binb), 0x004E4942) + bytes(binb)
    open(p, "wb").write(out)
mode, glb = sys.argv[1], sys.argv[2]
j, binb = load(glb)
assert len(j["images"]) == 1, j["images"]
im = j["images"][0]; bv = j["bufferViews"][im["bufferView"]]
if mode == "get":
    open(sys.argv[3], "wb").write(binb[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])
else:
    new = open(sys.argv[3], "rb").read()
    # rebuild the binary chunk with the image view replaced, keeping every other view's bytes
    views = j["bufferViews"]; nb = bytearray()
    for i, v in enumerate(views):
        data = new if i == im["bufferView"] else binb[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
        while len(nb) % 4: nb += b"\0"
        v["byteOffset"] = len(nb); v["byteLength"] = len(data); nb += data
    im["mimeType"] = "image/jpeg"
    save(sys.argv[4], j, nb)
