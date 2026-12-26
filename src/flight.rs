use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use tokio::sync::OwnedMutexGuard;

type Locks = Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>;

#[derive(Default)]
pub struct Flights {
    locks: Locks,
}

pub struct Flight<'a> {
    locks: &'a Locks,
    key: &'a str,
    guard: Option<OwnedMutexGuard<()>>,
}

impl Flights {
    pub async fn board<'a>(&'a self, key: &'a str) -> Flight<'a> {
        let lock = match self.locks.lock() {
            Ok(mut locks) => locks.entry(key.to_string()).or_default().clone(),
            Err(_) => Arc::default(),
        };
        let mut flight = Flight {
            locks: &self.locks,
            key,
            guard: None,
        };
        flight.guard = Some(lock.lock_owned().await);
        flight
    }
}

impl Drop for Flight<'_> {
    fn drop(&mut self) {
        self.guard = None;
        if let Ok(mut locks) = self.locks.lock()
            && locks
                .get(self.key)
                .is_some_and(|lock| Arc::strong_count(lock) == 1)
        {
            locks.remove(self.key);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn one_at_a_time_per_key_and_nothing_is_left_behind() {
        let flights = Flights::default();
        let first = flights.board("a").await;
        let other = flights.board("b").await;
        let mut second = Box::pin(flights.board("a"));
        assert!(futures_now(&mut second).await.is_none());
        drop(first);
        drop(second.await);
        let mut given_up = Box::pin(flights.board("b"));
        assert!(futures_now(&mut given_up).await.is_none());
        drop(given_up);
        drop(other);
        assert!(flights.locks.lock().unwrap().is_empty());
    }

    async fn futures_now<F: Future + Unpin>(f: &mut F) -> Option<F::Output> {
        tokio::time::timeout(std::time::Duration::from_millis(5), f)
            .await
            .ok()
    }
}
