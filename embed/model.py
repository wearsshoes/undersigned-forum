import json,pathlib,numpy as np
from fastembed import TextEmbedding
NAME="google/embeddinggemma-300m"; PREFIX="task: sentence similarity | query: "; HERE=pathlib.Path(__file__).parent
M=TextEmbedding(NAME,threads=2)
def raw(texts,batch=8):
    """Unit vectors. Sorted by length first, so short sentences aren't padded to match long ones."""
    if not texts: return np.zeros((0,768),np.float32)
    o=sorted(range(len(texts)),key=lambda i:len(texts[i])); v=np.array(list(M.embed([PREFIX+texts[i] for i in o],batch_size=batch)),np.float32)
    out=np.empty_like(v); out[o]=v; return out
bits=lambda v:["".join("1" if x else "0" for x in r) for r in v]
