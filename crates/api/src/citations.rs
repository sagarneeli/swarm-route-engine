//! Holds the model to the facts it was given.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct Fact {
    pub id: String,
    pub text: String,
}

/// A sentence passes when it cites at least one fact, cites only real facts, and
/// takes every number from the facts it cites.
pub fn is_supported(sentence: &str, facts: &[Fact]) -> bool {
    let mut prose = String::new();
    let mut cited = Vec::new();
    let mut rest = sentence;
    while let Some((before, after)) = rest.split_once('[') {
        let Some((id, after)) = after.split_once(']') else { return false };
        let Some(fact) = facts.iter().find(|f| f.id == id) else { return false };
        prose += before;
        prose.push(' ');
        cited.push(numbers(&fact.text));
        rest = after;
    }
    prose += rest;
    !cited.is_empty() && numbers(&prose).iter().all(|n| cited.iter().flatten().any(|c| c == n))
}

/// Every number in the text. Values compare equal however they are written, so 366 is 366.0.
fn numbers(text: &str) -> Vec<f64> {
    text.split(|c: char| !c.is_ascii_digit() && c != '.' && c != ',')
        .filter_map(|word| word.trim_matches(['.', ',']).replace(',', "").parse().ok())
        .collect()
}

/// Collects streamed text and releases it one whole sentence at a time.
#[derive(Default)]
pub struct Sentences(String);

impl Sentences {
    pub fn push(&mut self, text: &str) {
        self.0 += text;
    }

    /// A sentence ends at . ! or ? once the next word has begun. A citation may
    /// follow the punctuation, so an opening bracket does not count as a word.
    pub fn next_sentence(&mut self) -> Option<String> {
        let ends = self.0.match_indices(['.', '!', '?']);
        let end = ends.map(|(i, _)| i + 1).find_map(|end| {
            let mut at = end;
            loop {
                let rest = &self.0[at..];
                let word = rest.trim_start();
                let begins = at + rest.len() - word.len();
                if word.starts_with('[') {
                    at = begins + word.find(']')? + 1;
                } else {
                    return (begins > at && !word.is_empty()).then_some(begins);
                }
            }
        })?;
        let rest = self.0.split_off(end);
        Some(std::mem::replace(&mut self.0, rest).trim().to_owned())
    }

    pub fn rest(&self) -> &str {
        self.0.trim()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts() -> Vec<Fact> {
        let fact = |id: &str, text: &str| Fact { id: id.into(), text: text.into() };
        vec![
            fact("f1", "The best possible route takes 366.0 seconds."),
            fact("f2", "Ants found 380.1 seconds, 3.9% slower than the best possible."),
        ]
    }

    #[test]
    fn supported_sentences_pass() {
        for ok in [
            "The best route takes 366.0 seconds [f1].",
            "Ants were 3.9% slower [f2].",
            "Ants took 380.1 seconds against 366.0 [f1][f2].",
            "Ants came close but did not win [f2].",
            "The best is 366 seconds [f1].",
        ] {
            assert!(is_supported(ok, &facts()), "{ok}");
        }
    }

    #[test]
    fn unsupported_sentences_fail() {
        for bad in [
            "The best route takes 366.0 seconds.",
            "Ants are optimal.",
            "Ants were 2% slower [f2].",
            "Ants took 380.1 seconds [f1].",
            "Ants took 380.1 seconds [f9].",
            "Ants were 3.9% slower [f2] [f12].",
            "Ants were 3.9% slower [source].",
        ] {
            assert!(!is_supported(bad, &facts()), "{bad}");
        }
    }

    #[test]
    fn sentences_are_released_whole() {
        let mut s = Sentences::default();
        let mut out = Vec::new();
        for piece in
            ["It takes 36", "6.", "0 seconds", ". ", "[f1]", " Ants lost [f2]! ", "The", " end"]
        {
            s.push(piece);
            while let Some(sentence) = s.next_sentence() {
                out.push(sentence);
            }
        }
        assert_eq!(out, ["It takes 366.0 seconds. [f1]", "Ants lost [f2]!"]);
        assert_eq!(s.rest(), "The end");
    }
}
