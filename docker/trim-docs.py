"""Reduce the Asterisk XML documentation to what the engine needs at runtime.

Asterisk keeps the whole file parsed in memory. Only <configInfo> is required to start (Stasis and every
module with declared options); for the other entries name and synopsis are kept, so that modules register
without warnings and the command-line lists stay readable. Runs while the image is built.
"""
import sys
import xml.etree.ElementTree as ET

source, target = sys.argv[1:]
with open(source, encoding='utf-8') as file:
    text = file.read()
root = ET.fromstring(text)
for entry in root:
    if entry.tag in ('configInfo', 'module'):
        continue
    for child in list(entry):
        if child.tag != 'synopsis':
            entry.remove(child)
with open(target, 'w', encoding='utf-8') as file:
    file.write(text[:text.index('<docs')] + ET.tostring(root, encoding='unicode') + '\n')
