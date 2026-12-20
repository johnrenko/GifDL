import http.client
import io
import json
import threading
import os
import unittest
from unittest.mock import patch

import server


class FetchPortTests(unittest.TestCase):
    def test_uses_render_port_when_memedrop_port_is_missing(self):
        with patch.dict(os.environ, {"PORT": "10000"}, clear=True):
            self.assertEqual(server.fetch_port(), 10000)

    def test_memedrop_port_takes_precedence(self):
        with patch.dict(
            os.environ,
            {"PORT": "10000", "MEMEDROP_FETCH_PORT": "8080"},
            clear=True,
        ):
            self.assertEqual(server.fetch_port(), 8080)

    def test_defaults_to_8080(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(server.fetch_port(), 8080)


class AuthorizationTests(unittest.TestCase):
    def test_allows_requests_when_api_key_is_not_configured(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertTrue(server.request_is_authorized(None))

    def test_requires_matching_bearer_token(self):
        with patch.dict(os.environ, {"MEMEDROP_API_KEY": "secret"}, clear=True):
            self.assertTrue(server.request_is_authorized("Bearer secret"))
            self.assertFalse(server.request_is_authorized("Bearer wrong"))
            self.assertFalse(server.request_is_authorized(None))


class ResolutionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=cls.http.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()

    def resolve(self, cobalt=None, url="https://x.com/example/status/1", status=200):
        with patch.dict(os.environ, {}, clear=True), patch.object(server.urlrequest, "urlopen") as upstream:
            if isinstance(cobalt, Exception):
                upstream.side_effect = cobalt
            else:
                upstream.return_value = io.BytesIO(json.dumps(cobalt).encode())
            client = http.client.HTTPConnection(*self.http.server_address, timeout=3)
            self.addCleanup(client.close)
            client.request("POST", "/resolve", json.dumps({"url": url}),
                           {"Host": "service.example", "X-Forwarded-Proto": "https"})
            result = client.getresponse()
            self.assertEqual(result.status, status)
            if cobalt is None:
                upstream.assert_not_called()
            return json.load(result)

    def test_direct_and_redirect(self):
        url = "https://cdn.example/a.mp4?x=1"
        expected = dict(status="ready", mediaURL=url, filename="a.mp4",
                        mimeType="video/mp4", jobID=None, errorMessage=None)
        self.assertEqual(self.resolve(url=url), expected)
        self.assertEqual(self.resolve(dict(status="redirect", url=url)), expected)

    def test_tunnel(self):
        result = self.resolve(dict(status="tunnel", url="http://cobalt/t?a=b", filename="a.gif"))
        self.assertEqual(result["mediaURL"], "https://service.example/proxy?target=http%3A%2F%2Fcobalt%2Ft%3Fa%3Db")
        self.assertEqual(result["mimeType"], "image/gif")

    def test_picker(self):
        url = "https://cdn.example/first.jpg"
        result = self.resolve(dict(status="picker", picker=[{}, {"url": url}, {"url": "other"}]))
        self.assertEqual(result["mediaURL"], url)
        self.assertEqual(self.resolve(dict(status="picker", picker=[]))["status"], "failed")

    def test_processing_and_http_failures(self):
        result = self.resolve(dict(status="local-processing", output={"filename": "a.mp4"}))
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["filename"], "a.mp4")
        error = server.urlerror.HTTPError("https://example.org", 403, "Forbidden", {},
                                         io.BytesIO(b'{"status":"error","error":{"code":"private"}}'))
        self.assertEqual(self.resolve(error)["errorMessage"], "cobalt error: private")
        self.assertEqual(self.resolve(url="", status=400), {"error": "Missing url"})


if __name__ == "__main__":
    unittest.main()
