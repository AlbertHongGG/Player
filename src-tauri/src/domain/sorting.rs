use std::cmp::Ordering;

/// Case-insensitive natural sort comparator (e.g. "EP2.mp4" < "EP10.mp4").
pub fn natural_cmp(a: &str, b: &str) -> Ordering {
    let mut ai = a.chars().peekable();
    let mut bi = b.chars().peekable();

    loop {
        match (ai.peek(), bi.peek()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(&ac), Some(&bc)) if ac.is_ascii_digit() && bc.is_ascii_digit() => {
                let mut a_digits = String::new();
                while let Some(&c) = ai.peek() {
                    if c.is_ascii_digit() {
                        a_digits.push(c);
                        ai.next();
                    } else {
                        break;
                    }
                }

                let mut b_digits = String::new();
                while let Some(&c) = bi.peek() {
                    if c.is_ascii_digit() {
                        b_digits.push(c);
                        bi.next();
                    } else {
                        break;
                    }
                }

                let a_trimmed = a_digits.trim_start_matches('0');
                let b_trimmed = b_digits.trim_start_matches('0');

                let num_cmp = a_trimmed
                    .len()
                    .cmp(&b_trimmed.len())
                    .then_with(|| a_trimmed.cmp(b_trimmed));

                if num_cmp != Ordering::Equal {
                    return num_cmp;
                }

                // Tie-break equal numeric values by original digit count (e.g. "01" < "001")
                let len_cmp = a_digits.len().cmp(&b_digits.len());
                if len_cmp != Ordering::Equal {
                    return len_cmp;
                }
            }
            (Some(_), Some(_)) => {
                let ac = ai.next().unwrap();
                let bc = bi.next().unwrap();
                let al = ac.to_lowercase();
                let bl = bc.to_lowercase();
                let char_cmp = al.cmp(bl);
                if char_cmp != Ordering::Equal {
                    return char_cmp;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sorts_episodes_naturally() {
        let mut names = vec!["EP10.mp4", "EP2.mp4", "EP1.mp4", "EP20.mp4", "ep3.mp4"];
        names.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(
            names,
            vec!["EP1.mp4", "EP2.mp4", "ep3.mp4", "EP10.mp4", "EP20.mp4"]
        );
    }

    #[test]
    fn handles_leading_zeros_and_unicode() {
        let mut names = vec!["第12話.mp4", "第2話.mp4", "第01話.mp4", "第001話.mp4"];
        names.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(
            names,
            vec!["第01話.mp4", "第001話.mp4", "第2話.mp4", "第12話.mp4"]
        );
    }
}
