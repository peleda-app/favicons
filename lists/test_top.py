import gzip
import io
import unittest
import zipfile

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
        self.assertIsNone(top.problem(old, [], 10))
        self.assertIsNone(top.problem(old[:8] + ["a.example", "b.example"], old, 10))
        self.assertIn("previous", top.problem(old[:5] + ["x"] * 5, old, 10))
        self.assertIn("only 9", top.problem(old[:9], old, 10))

    def test_the_list_explains_itself_in_comments(self):
        for line in top.header(100_000, "2026-01-01").splitlines():
            self.assertTrue(line.startswith("#"), line)


if __name__ == "__main__":
    unittest.main()
