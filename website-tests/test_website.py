"""Exercise the real Streamlit UI with the bundled recorded experiment."""
import unittest
from pathlib import Path
from streamlit.testing.v1 import AppTest

ROOT = Path(__file__).resolve().parents[1]


class WebsiteTests(unittest.TestCase):
    def test_challenge_results_and_original_pages(self):
        app = AppTest.from_file(str(ROOT / 'app.py'), default_timeout=45).run()
        self.assertEqual(len(app.exception), 0)
        navigation = app.sidebar.radio[0]
        self.assertEqual(set(navigation.options), {'About', 'Localization Challenge', 'Maps', 'Live Demo', 'Geometric Verification', 'AVGR', 'Results', 'Theory'})
        links = app.get('link_button')
        self.assertTrue(any(link.proto.url == 'https://yudianke.github.io/SALAD_Localization_Demo/' for link in links))
        navigation.set_value('Localization Challenge').run()
        self.assertEqual(len(app.exception), 0)
        self.assertEqual(len(app.error), 0)
        original = app.session_state['challenge_query']
        next(r for r in app.radio if r.label == 'Your choice').set_value('A')
        next(b for b in app.button if b.label == 'Reveal the evidence').click().run()
        self.assertEqual(len(app.exception), 0)
        self.assertEqual(len(app.dataframe[0].value), 3)
        self.assertIn('RANSAC inliers', app.dataframe[0].value.columns)
        next(b for b in app.button if b.label == 'Next challenge').click().run()
        self.assertNotEqual(app.session_state['challenge_query'], original)
        app.sidebar.radio[0].set_value('Results').run()
        self.assertEqual(len(app.exception), 0)
        next(r for r in app.radio if r.label == 'Route split').set_value('test').run()
        self.assertEqual(len(app.dataframe[0].value), 6)
        next(r for r in app.radio if r.label == 'Benchmark source').set_value('live').run()
        self.assertEqual(len(app.dataframe[0].value), 6)
        self.assertEqual(len(app.exception), 0)
        for page in ('Maps', 'Live Demo', 'Geometric Verification', 'AVGR', 'Theory'):
            app.sidebar.radio[0].set_value(page).run()
            self.assertEqual(len(app.exception), 0, page)

    def test_old_entry_point_opens_the_complete_website(self):
        app = AppTest.from_file(str(ROOT / 'app_with_challenge.py'), default_timeout=45).run()
        self.assertEqual(len(app.exception), 0)
        self.assertIn('Localization Challenge', app.sidebar.radio[0].options)


if __name__ == '__main__':
    unittest.main()
