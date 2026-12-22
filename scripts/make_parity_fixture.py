"""Reference scores from scikit-learn's TfidfVectorizer for tests/engine.parity.test.js.

usage: python make_parity_fixture.py cases.json out.json
Configuration is exactly the paper's Table 4.3.
"""
import json, sys
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

cases = json.load(open(sys.argv[1]))
out = []
for c in cases:
    vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)
    m = vec.fit_transform([c["query"]] + c["docs"])
    scores = (cosine_similarity(m[0], m[1:])[0] * 100).tolist()
    out.append({**c, "scores": scores, "vocabulary": len(vec.vocabulary_)})
json.dump(out, open(sys.argv[2], "w"))
print("cases", len(out), "sklearn", __import__("sklearn").__version__)
