"""Copy a compact, attributable read-only snapshot of the existing experiment."""
import csv
import gzip
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / 'dist' / 'assets' / 'evidence'

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with (ROOT/'data/evaluation/per_candidate.csv').open(newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    ids = [0, 14277, 15843, 20300]
    chosen = [r for r in rows if int(r['query_frame_index']) in ids and int(r['rank']) <= 3]
    needed = {r['evidence_id'] for r in chosen}
    geometry = {}
    with gzip.open(ROOT/'data/evaluation/geometry_evidence.jsonl.gz','rt',encoding='utf-8') as f:
        for line in f:
            entry=json.loads(line)
            if entry['evidence_id'] in needed:
                # Keep the complete original geometry: grid occupancy must use every inlier.
                geometry[entry['evidence_id']]={k:entry[k] for k in ('query_xy','database_xy','query_size_wh','database_size_wh','inlier_mask','total_matches','inlier_count','inlier_ratio','geometry_accepted','geometry_reason')}
    def image_path(path):
        name=path.replace('/','_')
        shutil.copyfile(ROOT/'data/prepared'/path, OUT/name)
        return './assets/evidence/'+name
    cases=[]
    for query in ids:
        group=[r for r in chosen if int(r['query_frame_index'])==query]
        if not group: continue
        methods={}
        for method in ('netvlad','salad'):
            candidates=[]
            for row in sorted((r for r in group if r['method']==method),key=lambda r:int(r['rank'])):
                candidates.append({'id':int(row['database_frame_index']),'rank':int(row['rank']),'image':image_path(row['database_image']),'similarity':float(row['similarity']),'gpsMatch':row['gps_match']=='True','distance':float(row['gps_distance_m']) if row['gps_distance_m'] else None,'geometry':geometry[row['evidence_id']]})
            methods[method]=candidates
        cases.append({'id':query,'image':image_path(group[0]['query_image']),'methods':methods})
    test=json.loads((ROOT/'data/comparative_test/summary.json').read_text())
    metrics={key:value['live'] for key,value in test['systems'].items()}
    payload={'source':'Repository recorded experiment; not live inference','dataset':'UQ St Lucia Multiple Times of Day','queryCount':test['query_count'],'gpsThresholdMeters':25,'cases':cases,'metrics':metrics,'ablations':test['cached_ablations'],'frozenParameters':test['frozen_parameters']}
    (OUT/'cases.json').write_text(json.dumps(payload,separators=(',',':')),encoding='utf-8')
    print(f'Exported {len(cases)} recorded queries and {len(geometry)} pairs to {OUT}')

if __name__=='__main__':main()
