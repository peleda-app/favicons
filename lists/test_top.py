import gzip
import io
import pathlib
import tempfile
import unittest
import zipfile
from unittest import mock

import top

SUFFIXES = top.Suffixes("// test\ncom\norg\nco.uk\n*.ck\n!www.ck\ngithub.io\n")


class Top(unittest.TestCase):
    def test_reads_every_source(self):
        with io.BytesIO() as raw:
            with zipfile.ZipFile(raw, "w") as z:
                z.writestr("top-1m.csv", "1,api.example.com\n2,example.org\n")
            self.assertEqual(list(top.umbrella(raw.getvalue()))[1], (2, "example.org"))
        crux = gzip.compress(b"origin,rank\nhttps://www.example.com,1000\n")
        self.assertEqual(list(top.crux(crux)), [(1000, "https://www.example.com")])
        majestic = b"GlobalRank,TldRank,Domain\n1,1,example.com\n"
        self.assertEqual(list(top.majestic(majestic)), [(1, "example.com")])

    def test_folds_hosts_into_registrable_domains(self):
        for host, domain in {
            "a.b.example.com": "example.com",
            "shop.example.co.uk": "example.co.uk",
            "me.github.io": "me.github.io",
            "a.b.ck": "a.b.ck",
            "www.ck": "www.ck",
            "co.uk": None,
        }.items():
            self.assertEqual(SUFFIXES.registrable(host), domain, host)
        self.assertIsNone(top.host_of("192.0.2.1"))
        self.assertEqual(top.host_of("https://www.example.com:443/x"), "www.example.com")

    def test_adds_the_scores_and_leaves_out_hosts_that_are_not_websites(self):
        lists = {
            "majestic": {"example.com": 2, "example.org": 1},
            "umbrella": {"api.example": 1, "example.com": 1},
            "crux": {"example.com": 1000},
        }
        self.assertEqual(top.combine(lists, 10), ["example.com", "example.org"])

    def test_notices_a_broken_source(self):
        old = [f"site{i}.example" for i in range(10)]
        with mock.patch.multiple(top, SIZES=[5, 10], CHECKED=10):
            self.assertIsNone(top.problem(old, []))
            self.assertIsNone(top.problem(old[:8] + ["a.example", "b.example"], old))
            self.assertIn("previous", top.problem(old[:5] + ["x"] * 5, old))
            self.assertIn("only 9", top.problem(old[:9], old))

    def test_names_the_files_after_their_size(self):
        self.assertEqual(
            [top.name(size) for size in (100, 500, 1_000, 200_000, 1_000_000)],
            ["top-100.txt", "top-500.txt", "top-1k.txt", "top-200k.txt", "top-1m.txt"],
        )

    def test_writes_the_most_popular_sites_of_each_size_by_name(self):
        ranked = ["d.example", "b.example", "c.example", "a.example"]
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(top, "SIZES", [2, 4]):
            out = pathlib.Path(tmp) / "out"
            top.write(out, ranked, pathlib.Path(tmp) / "none")
            self.assertEqual(
                {path.name for path in out.iterdir()},
                {"README.md", "LICENSE", "top-2.txt", "top-4.txt"},
            )
            self.assertEqual(top.domains(out / "top-2.txt"), ["b.example", "d.example"])
            self.assertEqual(top.domains(out / "top-4.txt"), sorted(ranked))
            self.assertIn("ShareAlike 4.0", (out / "LICENSE").read_text(encoding="utf-8"))
            for size in (2, 4):
                self.assertIn(top.name(size), (out / "README.md").read_text(encoding="utf-8"))

    def test_keeps_a_file_until_enough_of_it_changed(self):
        old = [f"site{i:03}.example" for i in range(100)]
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "top-100.txt"
            published = top.page(old, 100)
            path.write_text(published, encoding="utf-8")
            for changed, kept in ((0, True), (2, True), (3, False)):
                new = old[changed:] + [f"new{i}.example" for i in range(changed)]
                self.assertEqual(top.current(path, new, 100) == published, kept, changed)
                self.assertIn(top.current(path, new, 100), (published, top.page(new, 100)))
            path.write_text("# older format\n" + "\n".join(reversed(old)) + "\n", encoding="utf-8")
            self.assertEqual(top.current(path, old, 100), published)


if __name__ == "__main__":
    unittest.main()
