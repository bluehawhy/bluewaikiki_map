"""Create the openly licensed lane index from a verified Geofabrik OSM PBF.
Usage: python -m pip install osmium==4.4.0
       python tools/build-osm-lane-index.py south-korea.osm.pbf
"""
import argparse
from pathlib import Path
import json
import osmium

CLASSES={'motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','service','motorway_link','trunk_link','primary_link','secondary_link','tertiary_link'}
def number(v):
    v = (v or '').strip()
    return int(v) if v.isascii() and v.isdecimal() and len(v)<=2 and 1<=int(v)<=16 else 0

def varint(out,n):
    while n>=128:
        out.append((n & 127)|128)
        n >>= 7
    out.append(n)

def main():
    p=argparse.ArgumentParser()
    p.add_argument('extract',type=Path)
    p.add_argument('--output',type=Path,default=Path('web/data/osm-lanes'))
    args=p.parse_args()
    reader=osmium.io.Reader(str(args.extract))
    stamp=reader.header().get('osmosis_replication_timestamp')
    reader.close()
    rows={}
    for way in osmium.FileProcessor(str(args.extract),osmium.osm.WAY).with_filter(osmium.filter.KeyFilter('highway')):
        t=way.tags
        if t.get('highway') not in CLASSES:
            continue
        n,forward,backward=(number(t.get(k)) for k in ('lanes','lanes:forward','lanes:backward'))
        if not n and forward and backward and forward+backward<=16:n=forward+backward
        if n: rows[way.id]=(n,forward if forward and backward and forward+backward==n else 0)
    data=bytearray(b'BWL1')
    varint(data,len(rows))
    prev=0
    for id,(total,forward) in sorted(rows.items()):
        varint(data,id-prev)
        # The second value is reserved for the center of asymmetric two-way ways.
        varint(data,total*32+forward)
        prev=id
    args.output.mkdir(parents=True,exist_ok=True)
    manifest={'timestamp':stamp,'license':'ODbL-1.0','license_url':'https://www.openstreetmap.org/copyright',
        'source':'Geofabrik South Korea dated OpenStreetMap extract','ways':len(rows),'chunks':[]}
    for offset in range(0,len(data),18000):
        filename=f'lanes-{offset//18000:02d}.bin'
        (args.output/filename).write_bytes(data[offset:offset+18000])
        manifest['chunks'].append(filename)
    (args.output/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print(stamp,len(rows),len(data),len(manifest['chunks']),{i:rows.get(i) for i in [230396753,586920286,501658266,320476990]})
if __name__=='__main__':main()
