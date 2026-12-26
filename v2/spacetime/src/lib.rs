//! Cozy Bistro 3D — SpacetimeDB module.
//!
//! Hosts cloud saves, leaderboards, achievement progress, friends, and
//! co-owned restaurants. The TypeScript client at v2/src/cloud/
//! talks to this module over WebSocket (auto-generated bindings).
//!
//! ## Identity model
//!
//! Every player is identified by their SpacetimeDB `Identity` (a stable
//! per-browser key). A row in `player` is created on first connect.
//!
//! ## Restaurants
//!
//! A `restaurant` row has one owner Identity. Co-owners (future phase)
//! are tracked separately. The latest save snapshot is kept in
//! `save_snapshot` — one row per restaurant, updated in place.

mod tables;
mod reducers;
// Pure rule files (no database in them) — tested on the PC by the
// rules-tests crate: `npm run test:server` in v2/.
pub mod wish_rules;
pub mod holiday_rules;
pub mod guest_tick_rules;
pub mod login_rules;
pub mod message_rules;
pub mod wash_rules;
// Views: what the server hands each caller out of the server-only lists.
mod views;

// Re-export everything so SpacetimeDB's macros can find the symbols.
pub use tables::*;
pub use reducers::*;
