import unittest
from unittest.mock import MagicMock, patch
from scripts import start_website as launcher


class LauncherTests(unittest.TestCase):
    def test_busy_port_never_starts_or_stops_a_server(self):
        with patch.object(launcher.sys, 'argv', ['launcher']), \
             patch.object(launcher, 'check_environment', return_value=([], [])), \
             patch.object(launcher.socket, 'socket') as socket, \
             patch.object(launcher.subprocess, 'Popen') as spawn, \
             patch.object(launcher.webbrowser, 'open') as browser:
            socket.return_value.__enter__.return_value.connect_ex.return_value = 0
            self.assertEqual(launcher.main(), 1)
            spawn.assert_not_called()
            browser.assert_not_called()

    def test_browser_opens_only_after_server_health_succeeds(self):
        process = MagicMock()
        process.poll.side_effect = [None, 0]
        process.wait.return_value = 0
        events = []
        with patch.object(launcher.sys, 'argv', ['launcher', '--port', '8517']), \
             patch.object(launcher, 'check_environment', return_value=([], [])), \
             patch.object(launcher.socket, 'socket') as socket, \
             patch.object(launcher.subprocess, 'Popen', return_value=process) as spawn, \
             patch.object(launcher, 'urlopen') as health, \
             patch.object(launcher.webbrowser, 'open', side_effect=lambda url: events.append(('browser', url))):
            socket.return_value.__enter__.return_value.connect_ex.return_value = 1
            response = MagicMock()
            response.__enter__.return_value.status = 200
            health.side_effect = lambda url, **kw: (events.append(('health', url)), response)[1]
            self.assertEqual(launcher.main(), 0)
            self.assertEqual(events, [('health', 'http://127.0.0.1:8517/_stcore/health'), ('browser', 'http://127.0.0.1:8517/')])
            self.assertIn('--server.address=127.0.0.1', spawn.call_args.args[0])
            self.assertIn(str(launcher.ROOT / 'app.py'), spawn.call_args.args[0])
            process.terminate.assert_not_called()
