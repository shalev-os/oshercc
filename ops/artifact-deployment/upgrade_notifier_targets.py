#!/usr/bin/env python3
"""Update only the post-authentication flag routing on the installed receiver."""
import sys
from pathlib import Path

START = "        # The GitHub identity for osher.cc is also the identity for its\n"
END = "        self.send_response(202)\n"
BEFORE = '''        if not authorized:
            self.send_error(403)
            return
        try:
            delivered = record_delivery(self.headers, site, os.environ["RUNTIME_DIRECTORY"],
                                        group_id=grp.getgrnam("osher-artifact-read").gr_gid)
        except (ReleaseError, ValueError, OSError):
            self.send_error(400)
            return
        if not delivered:
            self.send_error(409)
            return
'''
ROUTING = '''        for target in delivered:
            flag = os.path.join(os.environ["RUNTIME_DIRECTORY"], target)
            try:
                fd = os.open(flag, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            except FileExistsError:
                pass
            else:
                os.close(fd)
'''

def upgrade(source):
    if source.count(START) != 1 or source.count(BEFORE + START) != 1 or source.count(END) != 1:
        raise ValueError("Unexpected installed receiver")
    before, rest = source.split(START)
    old, after = rest.split(END)
    if 'console_flag = os.path.join' not in old or '], site)' not in old:
        raise ValueError("Unexpected flag routing")
    result = before + ROUTING + END + after
    compile(result, "receiver", "exec")
    return result

if __name__ == "__main__":
    sys.stdout.write(upgrade(Path(sys.argv[1]).read_text()))
