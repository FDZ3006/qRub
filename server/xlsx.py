"""Bounded OOXML reader. Never evaluate formulas or follow links."""
import sys,zipfile,json,re,posixpath
from xml.etree import ElementTree as ET
from pathlib import Path

def read(path):
    if path.stat().st_size>20_000_000: raise ValueError('size')
    z=zipfile.ZipFile(path)
    names=z.namelist()
    if len(names)>300 or len(names)!=len(set(names)) or sum(x.file_size for x in z.infolist())>64_000_000:raise ValueError('archive')
    def xml(n):
        b=z.read(n)
        if b'<!' in b: raise ValueError('markup')
        return ET.fromstring(b)
    def rel(n):
        return {x.get('Id'):x.get('Target') for x in xml(n)} if n in names else {}
    def string(x):return ''.join(t.text or '' for t in x.findall('.//{*}t'))
    strings=[string(x) for x in xml('xl/sharedStrings.xml')] if 'xl/sharedStrings.xml' in names else []
    sheets={}
    for s in xml('xl/workbook.xml').findall('.//{*}sheet'):
        n=posixpath.normpath(posixpath.join('xl',rel('xl/_rels/workbook.xml.rels')[next(v for k,v in s.items() if k.endswith('}id'))])).lstrip('/')
        root=xml(n)
        links=rel(posixpath.join(posixpath.dirname(n),'_rels',posixpath.basename(n)+'.rels'))
        cells={}; formulas={}; targets={}
        for row in root.findall('.//{*}row'):
            if len(cells)>20000: raise ValueError('rows')
            d={}
            for c in row.findall('{*}c'):
                a=c.get('r'); k=re.sub('[0-9]','',a); v=c.findtext('{*}v')
                if c.get('t')=='s':v=strings[int(v)]
                if c.get('t')=='inlineStr':v=string(c)
                if c.find('{*}f') is not None:formulas[a]=c.findtext('{*}f')
                if v:d[k]=v
            if d:cells[row.get('r')]=d
        for h in root.findall('.//{*}hyperlink'):
            targets[h.get('ref')]=links.get(next((v for k,v in h.items() if k.endswith('}id')),''),h.get('location'))
        sheets[s.get('name')]=dict(rows=cells,links=targets,formulas=formulas)
    return sheets
if __name__=='__main__':
    json.dump(read(Path(sys.argv[1])),sys.stdout)
