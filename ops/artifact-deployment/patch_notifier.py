#!/usr/bin/env python3
"""Produce a staged notifier revision from the known deployed source (no writes)."""
import sys
from pathlib import Path

IMPORT_ANCHOR = "class NotifyHandler(BaseHTTPRequestHandler):\n"
FLAG_ANCHOR = '        flag = os.path.join(os.environ["RUNTIME_DIRECTORY"], site)\n'
ADDITION = '''        try:
            delivered = record_delivery(self.headers, site, os.environ["RUNTIME_DIRECTORY"],
                                        group_id=grp.getgrnam("osher-artifact-read").gr_gid)
        except (ReleaseError, ValueError, OSError):
            self.send_error(400)
            return
        if not delivered:
            self.send_error(409)
            return
        # The GitHub identity for osher.cc is also the identity for its
        # separately built private console. No other repo may set this flag.
        if site == "osher.cc":
            console_flag = os.path.join(os.environ["RUNTIME_DIRECTORY"], "deploy.osher.cc")
            try:
                extra = os.open(console_flag, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            except FileExistsError:
                pass
            else:
                os.close(extra)
'''
def patched(text):
    if text.count(IMPORT_ANCHOR) != 1 or text.count(FLAG_ANCHOR) != 1 or "record_delivery" in text:
        raise ValueError("Unexpected deployed notifier source")
    before, after = text.split(FLAG_ANCHOR)
    expected = '        if not authorized:\n            self.send_error(403)\n            return\n'
    if not before.endswith(expected):
        raise ValueError("Existing authorization boundary did not match")
    output = text.replace(IMPORT_ANCHOR,
        "import grp\nfrom osher_record_artifact_delivery import record_delivery\n"
        "from osher_stage_actions_release import ReleaseError\n\n" + IMPORT_ANCHOR
    ).replace(FLAG_ANCHOR, ADDITION + FLAG_ANCHOR)
    compile(output, "staged-notifier", "exec")
    return output

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Pass the current audited notifier source")
    try:
        sys.stdout.write(patched(Path(sys.argv[1]).read_text()))
    except (ValueError, OSError, SyntaxError) as e:
        sys.exit("Could not stage notifier: incompatible installed code")
