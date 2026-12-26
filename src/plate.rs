use http::{HeaderName, HeaderValue};

use crate::contract::{H_MONO_OFFSET, H_OFFSET, Style};
use crate::palette::{Cutout, Frame, Offset};

const SIDE: f64 = 128.0;
const INSET: f64 = 0.18;
const CIRCLE: &str = "M64 0A64 64 0 0 1 64 128A64 64 0 0 1 64 0Z";
const SQUARE: &str = "M0 0h128v128H0Z";
const ROUNDED: &str = "M28.8 0h70.4A28.8 28.8 0 0 1 128 28.8v70.4A28.8 28.8 0 0 1 99.2 128H28.8A28.8 28.8 0 0 1 0 99.2V28.8A28.8 28.8 0 0 1 28.8 0Z";
const SUPERELLIPSE: &str = "M127.89 49.83Q128 64 127.89 78.17Q127.78 92.34 127.45 96.81Q127.12 101.27 126.56 104.43Q126 107.58 125.21 110.04Q124.42 112.5 123.38 114.49Q122.34 116.48 121.03 118.1Q119.72 119.72 118.1 121.03Q116.48 122.34 114.49 123.38Q112.5 124.42 110.04 125.21Q107.58 126 104.43 126.56Q101.27 127.12 96.81 127.45Q92.34 127.78 78.17 127.89Q64 128 49.83 127.89Q35.66 127.78 31.19 127.45Q26.73 127.12 23.57 126.56Q20.42 126 17.96 125.21Q15.5 124.42 13.51 123.38Q11.52 122.34 9.9 121.03Q8.28 119.72 6.97 118.1Q5.66 116.48 4.62 114.49Q3.58 112.5 2.79 110.04Q2 107.58 1.44 104.43Q0.88 101.27 0.55 96.81Q0.22 92.34 0.11 78.17Q0 64 0.11 49.83Q0.22 35.66 0.55 31.19Q0.88 26.73 1.44 23.57Q2 20.42 2.79 17.96Q3.58 15.5 4.62 13.51Q5.66 11.52 6.97 9.9Q8.28 8.28 9.9 6.97Q11.52 5.66 13.51 4.62Q15.5 3.58 17.96 2.79Q20.42 2 23.57 1.44Q26.73 0.88 31.19 0.55Q35.66 0.22 49.83 0.11Q64 0 78.17 0.11Q92.34 0.22 96.81 0.55Q101.27 0.88 104.43 1.44Q107.58 2 110.04 2.79Q112.5 3.58 114.49 4.62Q116.48 5.66 118.1 6.97Q119.72 8.28 121.03 9.9Q122.34 11.52 123.38 13.51Q124.42 15.5 125.21 17.96Q126 20.42 126.56 23.57Q127.12 26.73 127.45 31.19Q127.78 35.66 127.89 49.83Z";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    Square,
    Rounded,
    Superellipse,
    Circle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Theme {
    Light,
    Dark,
    Auto,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Plate {
    pub shape: Shape,
    pub theme: Theme,
}

impl Plate {
    pub const SHAPES: [&'static str; 4] = ["square", "rounded", "superellipse", "circle"];
    pub const THEMES: [&'static str; 2] = ["light", "dark"];

    pub fn auto(shape: &str) -> Option<Self> {
        let shape = match shape {
            "square" => Shape::Square,
            "rounded" => Shape::Rounded,
            "superellipse" => Shape::Superellipse,
            "circle" => Shape::Circle,
            _ => return None,
        };
        Some(Self {
            shape,
            theme: Theme::Auto,
        })
    }

    pub fn parse(shape: &str, theme: &str) -> Option<Self> {
        let shape = Self::auto(shape)?.shape;
        let theme = match theme {
            "light" => Theme::Light,
            "dark" => Theme::Dark,
            _ => return None,
        };
        Some(Self { shape, theme })
    }

    pub fn suffix(self) -> &'static str {
        match (self.shape, self.theme) {
            (Shape::Square, Theme::Light) => "/square/light",
            (Shape::Square, Theme::Dark) => "/square/dark",
            (Shape::Square, Theme::Auto) => "/square",
            (Shape::Rounded, Theme::Light) => "/rounded/light",
            (Shape::Rounded, Theme::Dark) => "/rounded/dark",
            (Shape::Superellipse, Theme::Light) => "/superellipse/light",
            (Shape::Superellipse, Theme::Dark) => "/superellipse/dark",
            (Shape::Circle, Theme::Light) => "/circle/light",
            (Shape::Circle, Theme::Dark) => "/circle/dark",
            (Shape::Circle, Theme::Auto) => "/circle",
            (Shape::Rounded, Theme::Auto) => "/rounded",
            (Shape::Superellipse, Theme::Auto) => "/superellipse",
        }
    }

    fn path(self) -> &'static str {
        match self.shape {
            Shape::Square => SQUARE,
            Shape::Rounded => ROUNDED,
            Shape::Superellipse => SUPERELLIPSE,
            Shape::Circle => CIRCLE,
        }
    }
}

fn header<'a>(palette: &'a [(HeaderName, HeaderValue)], name: &str) -> Option<&'a str> {
    palette
        .iter()
        .find(|(n, _)| n.as_str() == name)
        .and_then(|(_, v)| v.to_str().ok())
}

fn colour<'a>(palette: &'a [(HeaderName, HeaderValue)], name: &str, default: &'a str) -> &'a str {
    header(palette, name)
        .filter(|c| {
            c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())
        })
        .unwrap_or(default)
}

fn split_svg(svg: &str) -> Option<(&str, &str)> {
    let open_end = svg.find('>')?;
    let open = svg.get(..open_end)?;
    if !open.starts_with("<svg") || open.ends_with('/') {
        return None;
    }
    let view_box = open
        .split("viewBox=\"")
        .nth(1)
        .and_then(|rest| rest.split('"').next())?;
    let inner = svg.get(open_end + 1..)?.trim_end().strip_suffix("</svg>")?;
    Some((view_box, inner))
}

struct Paint {
    plate: String,
    mono: String,
    window: String,
}

fn paint(
    palette: &[(HeaderName, HeaderValue)],
    theme: Theme,
    style: Style,
    cutout: Option<&Cutout>,
) -> Paint {
    let (name, default_plate, default_mono, default_mono_plate) = match theme {
        Theme::Dark => ("dark", "#2c2c2e", "#d4d4d8", "#2c2c2e"),
        _ => ("light", "#f2f2f4", "#3a3a3c", "#ececf0"),
    };
    let mono = colour(palette, &format!("x-icon-{name}-mono"), default_mono).to_string();
    let behind = match style {
        Style::Color => colour(palette, &format!("x-icon-{name}-plate"), default_plate),
        Style::Mono => colour(
            palette,
            &format!("x-icon-{name}-mono-plate"),
            default_mono_plate,
        ),
    }
    .to_string();
    let plate = match (cutout, style) {
        (Some(c), Style::Color) => c.tile.to_string(),
        (Some(_), Style::Mono) => mono.clone(),
        (None, _) => behind.clone(),
    };
    Paint {
        plate,
        mono,
        window: behind,
    }
}

fn tint(inner: &str, with: &str) -> String {
    inner
        .replace("fill=\"#000000\"", with)
        .replace("fill=\"#000\"", with)
}

pub fn compose(
    svg: &[u8],
    plate: Plate,
    style: Style,
    palette: &[(HeaderName, HeaderValue)],
    frame: Frame,
) -> Option<Vec<u8>> {
    let svg = std::str::from_utf8(svg).ok()?;
    let (view_box, inner) = split_svg(svg)?;
    let cutout = frame.cutout.as_ref();
    let bleed = cutout.is_some()
        || (header(palette, "x-icon-fill") == Some("bleed") && style == Style::Color);
    let mut hasher = blake3::Hasher::new();
    hasher.update(svg.as_bytes());
    hasher.update(plate.suffix().as_bytes());
    hasher.update(style.as_str().as_bytes());
    let key = &hasher.finalize().to_hex()[..6];
    let mono = style == Style::Mono;
    let (style_el, fill, window_fill, mono_fill) = if plate.theme == Theme::Auto {
        let rules = |theme| {
            let p = paint(palette, theme, style, cutout);
            let mut css = format!(".p-{key}{{fill:{}}}", p.plate);
            if mono {
                css.push_str(&format!(".m-{key}{{fill:{}}}", p.mono));
            }
            if cutout.is_some() {
                css.push_str(&format!(".w-{key}{{fill:{}}}", p.window));
            }
            css
        };
        let css = format!(
            "<style>{}@media (prefers-color-scheme:dark){{{}}}</style>",
            rules(Theme::Light),
            rules(Theme::Dark)
        );
        let class = |name: &str| format!("class=\"{name}-{key}\"");
        (css, class("p"), class("w"), class("m"))
    } else {
        let p = paint(palette, plate.theme, style, cutout);
        let fill = |c: &str| format!("fill=\"{c}\"");
        (
            String::new(),
            fill(&p.plate),
            fill(&p.window),
            fill(&p.mono),
        )
    };
    let body = if mono {
        tint(inner, &mono_fill)
    } else {
        inner.to_string()
    };
    let path = plate.path();
    let head = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"128\" height=\"128\" viewBox=\"0 0 128 128\">";
    let out = if bleed {
        let size = SIDE * frame.scale();
        let at = (SIDE - size) / 2.0;
        let window = cutout.map_or_else(String::new, |c| {
            let [x, y, w, h] = c.window();
            let round = if c.round {
                format!(" rx=\"{:.2}\"", w * size / 2.0)
            } else {
                String::new()
            };
            format!(
                "<rect x=\"{:.2}\" y=\"{:.2}\" width=\"{:.2}\" height=\"{:.2}\"{round} {window_fill}/>",
                at + x * size,
                at + y * size,
                w * size,
                h * size
            )
        });
        let place = if at > 0.0 {
            format!("x=\"{at:.2}\" y=\"{at:.2}\" width=\"{size:.2}\" height=\"{size:.2}\"")
        } else {
            "width=\"128\" height=\"128\"".to_string()
        };
        format!(
            "{head}{style_el}<defs><path id=\"s-{key}\" d=\"{path}\"/><clipPath id=\"c-{key}\"><use href=\"#s-{key}\"/></clipPath></defs>\
             <use href=\"#s-{key}\" {fill}/>\
             <g clip-path=\"url(#c-{key})\">{window}<svg {place} viewBox=\"{view_box}\">{body}</svg></g></svg>"
        )
    } else {
        let (inset, size) = (SIDE * INSET, SIDE * (1.0 - 2.0 * INSET));
        let name = if mono { H_MONO_OFFSET } else { H_OFFSET };
        let (dx, dy) = header(palette, name)
            .and_then(Offset::parse)
            .unwrap_or_default();
        let (x, y) = (inset + size * dx / 100.0, inset + size * dy / 100.0);
        format!(
            "{head}{style_el}<path d=\"{path}\" {fill}/>\
             <svg x=\"{x:.2}\" y=\"{y:.2}\" width=\"{size:.2}\" height=\"{size:.2}\" viewBox=\"{view_box}\">{body}</svg></svg>"
        )
    };
    Some(out.into_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn palette() -> Vec<(HeaderName, HeaderValue)> {
        [
            ("x-icon-fill", "inset"),
            ("x-icon-light-plate", "#ebecfa"),
            ("x-icon-dark-plate", "#181b3f"),
            ("x-icon-light-mono", "#5a67f2"),
            ("x-icon-light-mono-plate", "#e7e9f8"),
            ("x-icon-dark-mono", "#6b77f3"),
            ("x-icon-dark-mono-plate", "#1d2044"),
        ]
        .into_iter()
        .map(|(n, v)| (HeaderName::from_static(n), HeaderValue::from_static(v)))
        .collect()
    }

    fn key<'a>(svg: &'a str, prefix: &str) -> &'a str {
        let at = svg.find(prefix).unwrap() + prefix.len();
        &svg[at..at + 6]
    }

    const ICON: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><path fill="#000000" d="M0 0h128v128H0Z"/></svg>"##;

    #[test]
    fn auto_theme_switches_plate_and_mask_with_the_system_scheme() {
        let colour = String::from_utf8(
            compose(
                ICON.as_bytes(),
                Plate::auto("rounded").unwrap(),
                Style::Color,
                &palette(),
                Frame::default(),
            )
            .unwrap(),
        )
        .unwrap();
        let k = key(&colour, ".p-");
        assert!(colour.contains(&format!(
            "<style>.p-{k}{{fill:#ebecfa}}@media (prefers-color-scheme:dark){{.p-{k}{{fill:#181b3f}}}}</style>"
        )));
        assert!(colour.contains(&format!("class=\"p-{k}\"")));
        let mono = String::from_utf8(
            compose(
                ICON.as_bytes(),
                Plate::auto("superellipse").unwrap(),
                Style::Mono,
                &palette(),
                Frame::default(),
            )
            .unwrap(),
        )
        .unwrap();
        let m = key(&mono, ".p-");
        assert_ne!(k, m);
        assert!(mono.contains(&format!(".p-{m}{{fill:#e7e9f8}}.m-{m}{{fill:#5a67f2}}@media (prefers-color-scheme:dark){{.p-{m}{{fill:#1d2044}}.m-{m}{{fill:#6b77f3}}}}")));
        assert!(mono.contains(&format!("<path class=\"m-{m}\" d=\"M0 0h128")));
        assert!(!mono.contains("#000000"));
        assert_eq!(Plate::auto("hexagon"), None);
        assert_eq!(Plate::auto("rounded").unwrap().suffix(), "/rounded");
    }

    #[test]
    fn puts_the_icon_on_a_themed_plate() {
        let out = compose(
            ICON.as_bytes(),
            Plate::parse("rounded", "dark").unwrap(),
            Style::Color,
            &palette(),
            Frame::default(),
        )
        .unwrap();
        let out = String::from_utf8(out).unwrap();
        assert!(out.contains("fill=\"#181b3f\""));
        assert!(out.contains("x=\"23.04\""));
        assert!(out.contains("viewBox=\"0 0 128 128\"><path fill=\"#000000\""));
        assert!(out.ends_with("</svg></svg>"));
        assert!(!out.contains("clipPath") && !out.contains(" id="));
        assert_eq!(out.matches(ROUNDED).count(), 1);
    }

    #[test]
    fn each_style_moves_by_its_own_offset() {
        let mut p = palette();
        for (name, value) in [("x-icon-offset", "0 10"), ("x-icon-mono-offset", "-5 0")] {
            p.push((
                HeaderName::from_static(name),
                HeaderValue::from_static(value),
            ));
        }
        let at = |style: Style, p: &[(HeaderName, HeaderValue)]| {
            let plate = Plate::parse("rounded", "dark").unwrap();
            String::from_utf8(compose(ICON.as_bytes(), plate, style, p, Frame::default()).unwrap())
                .unwrap()
        };
        assert!(at(Style::Color, &p).contains("<svg x=\"23.04\" y=\"31.23\""));
        assert!(at(Style::Mono, &p).contains("<svg x=\"18.94\" y=\"23.04\""));
        p[0].1 = HeaderValue::from_static("bleed");
        assert!(!at(Style::Color, &p).contains("31.23"));
    }

    #[test]
    fn a_cut_out_tile_becomes_the_plate_and_its_glyph_stays_visible() {
        let tile = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path fill="#000000" fill-rule="evenodd" d="M0 0H128V128H0zM12 40H116V88H12z"/></svg>"##;
        let frame = crate::palette::analyze_svg(tile).unwrap().frame;
        let draw = |style, theme: Option<&str>| {
            let plate = match theme {
                Some(theme) => Plate::parse("circle", theme),
                None => Plate::auto("circle"),
            };
            let out = compose(tile.as_bytes(), plate.unwrap(), style, &palette(), frame).unwrap();
            String::from_utf8(out).unwrap()
        };
        let mono = draw(Style::Mono, Some("light"));
        assert!(mono.contains("\" fill=\"#5a67f2\"/><g clip-path"), "{mono}");
        assert!(mono.contains(" fill=\"#e7e9f8\"/><svg x="), "{mono}");
        assert!(!mono.contains("#000000"));
        let color = draw(Style::Color, Some("light"));
        assert!(
            color.contains("\" fill=\"#000000\"/><g clip-path"),
            "{color}"
        );
        assert!(color.contains(" fill=\"#ebecfa\"/><svg x="), "{color}");
        let auto = draw(Style::Mono, None);
        for rule in ["{fill:#e7e9f8}", "{fill:#1d2044}"] {
            assert_eq!(auto.matches(rule).count(), 1, "{auto}");
        }
        assert!(auto.contains("class=\"w-"));
    }

    #[test]
    fn tints_the_mask_and_uses_the_mono_plate() {
        let out = compose(
            ICON.as_bytes(),
            Plate::parse("superellipse", "light").unwrap(),
            Style::Mono,
            &palette(),
            Frame::default(),
        )
        .unwrap();
        let out = String::from_utf8(out).unwrap();
        assert!(out.contains("fill=\"#e7e9f8\""));
        assert!(out.contains("fill=\"#5a67f2\" d=\"M0 0h128"));
        assert!(!out.contains("#000000"));
        assert!(out.contains(SUPERELLIPSE));
    }

    #[test]
    fn bleed_icons_fill_the_plate_and_bad_colours_fall_back() {
        let mut p = palette();
        p[0].1 = HeaderValue::from_static("bleed");
        p[2].1 = HeaderValue::from_static("red\"/><script>");
        let out = compose(
            ICON.as_bytes(),
            Plate::parse("rounded", "dark").unwrap(),
            Style::Color,
            &p,
            Frame::default(),
        )
        .unwrap();
        let out = String::from_utf8(out).unwrap();
        let k = key(&out, "id=\"s-");
        assert!(out.contains(&format!(
            "<clipPath id=\"c-{k}\"><use href=\"#s-{k}\"/></clipPath>"
        )));
        assert!(out.contains(&format!("<use href=\"#s-{k}\" fill=")));
        assert!(out.contains(&format!(
            "<g clip-path=\"url(#c-{k})\"><svg width=\"128\" height=\"128\""
        )));
        assert_eq!(out.matches(ROUNDED).count(), 1);
        assert!(!out.contains("script"));
        assert!(out.contains("fill=\"#2c2c2e\""));
    }

    #[test]
    fn a_square_plate_reaches_the_corners() {
        for (fill, clipped) in [("inset", false), ("bleed", true)] {
            let mut p = palette();
            p[0].1 = HeaderValue::from_static(fill);
            let plate = Plate::parse("square", "light").unwrap();
            let out = compose(ICON.as_bytes(), plate, Style::Color, &p, Frame::default()).unwrap();
            let out = String::from_utf8(out).unwrap();
            assert!(out.contains(&format!("d=\"{SQUARE}\"")));
            assert_eq!(out.contains("clipPath"), clipped);
        }
    }

    #[test]
    fn every_listed_plate_has_its_own_path() {
        for shape in Plate::SHAPES {
            assert_eq!(Plate::auto(shape).unwrap().suffix(), format!("/{shape}"));
            for theme in Plate::THEMES {
                assert_eq!(
                    Plate::parse(shape, theme).unwrap().suffix(),
                    format!("/{shape}/{theme}")
                );
            }
        }
    }

    #[test]
    fn parses_only_known_shapes_and_themes() {
        assert!(Plate::parse("hexagon", "dark").is_none());
        assert!(Plate::parse("rounded", "blue").is_none());
        assert_eq!(
            Plate::parse("superellipse", "light").unwrap().suffix(),
            "/superellipse/light"
        );
        assert!(
            compose(
                b"not svg",
                Plate::parse("rounded", "dark").unwrap(),
                Style::Color,
                &palette(),
                Frame::default()
            )
            .is_none()
        );
    }
}
