"""The embedding model, run locally. Only for calibration and offline development: the live site uses the same model on Cloudflare."""
import pathlib,numpy as np,onnxruntime as ort
from huggingface_hub import snapshot_download
from tokenizers import Tokenizer
NAME="google/embeddinggemma-2"; PREFIX="task: sentence similarity | query: "; HERE=pathlib.Path(__file__).parent
_d=snapshot_download("onnx-community/embeddinggemma-2-ONNX",local_dir=str(HERE/".model"),allow_patterns=["tokenizer.json","onnx/model.onnx","onnx/model.onnx_data"])
_o=ort.SessionOptions(); _o.intra_op_num_threads=2; _s=ort.InferenceSession(f"{_d}/onnx/model.onnx",_o); _t=Tokenizer.from_file(f"{_d}/tokenizer.json"); _t.enable_padding(); _n=[x.name for x in _s.get_outputs()]
def raw(texts,batch=8):
    """Unit vectors. Sorted by length first, so short sentences aren't padded to match long ones."""
    if not texts: return np.zeros((0,768),np.float32)
    o=sorted(range(len(texts)),key=lambda i:len(texts[i])); R=[]
    for i in range(0,len(o),batch):
        e=_t.encode_batch([PREFIX+texts[j] for j in o[i:i+batch]]); ids=np.array([x.ids for x in e],np.int64); m=np.array([x.attention_mask for x in e],np.int64)
        f={"input_ids":ids,"attention_mask":m}; f.update({q:np.zeros((0,512),np.float32) for q in("image_features","video_features","audio_features")})
        z=_s.run(None,f); w=[y for n,y in zip(_n,z) if "sentence" in n or("embed" in n and y.ndim==2)]; y=w[0] if w else (z[0]*m[...,None]).sum(1)/m.sum(1,keepdims=True)
        R.append(y[:,:768]/np.linalg.norm(y[:,:768],axis=1,keepdims=True))
    v=np.vstack(R).astype(np.float32); out=np.empty_like(v); out[o]=v; return out
