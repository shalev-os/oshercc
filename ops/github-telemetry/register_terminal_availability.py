#!/usr/bin/env python3
"""Register a fresh administrator-observed authenticated terminal check."""
import argparse
import os
import time
from register_terminal_release import write_evidence

def verified_availability(state, observed_at, now):
    if state not in ("online","offline") or type(observed_at) is not int or not now-120 <= observed_at <= now:
        raise ValueError("Missing or stale authenticated terminal check")
    return {"schema":1,"source":"authenticated-terminal-roundtrip","state":state,"observed_at":observed_at*1000}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state",choices=("online","offline"),required=True)
    parser.add_argument("--observed-at",type=int,required=True,help="Unix seconds of the actual authenticated check")
    parser.add_argument("--attest-authenticated-check",action="store_true",required=True,
                        help="Confirm a real authenticated round trip or positively verified service failure")
    args = parser.parse_args()
    if os.geteuid() != 0:
        parser.exit(1,"An authorized local administrator must register the observation.\n")
    try:
        observation = verified_availability(args.state,args.observed_at,int(time.time()))
        write_evidence(observation,name_to_write="availability.json")
    except (OSError,ValueError):
        parser.exit(1,"Terminal availability was not registered.\n")
    print("Fresh terminal availability observation registered: "+args.state)

if __name__ == "__main__":
    main()
