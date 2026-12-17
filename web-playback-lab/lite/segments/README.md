# Intro and credits timing data

Contains data from [IntroDB](https://introdb.app), available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

These JSON files are an ODbL-licensed derivative of the [IntroDB open-data export](https://api.introdb.app/open-data/). The retained rows describe intro and outro timings in milliseconds with confidence of at least 0.7. The filenames are keyed by the last two IMDb ID digits. Movie records use the IMDb ID. Episode records append the season and episode numbers separated by colons. The [manifest](manifest.json) records the input snapshot and checksum.

To regenerate the shards, download both the manifest and segments CSV archive from the same release and run `python3 import_introdb.py manifest.json segments.csv.gz`. The importer validates the input checksum.
