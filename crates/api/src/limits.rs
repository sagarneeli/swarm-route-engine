use std::collections::{HashMap, HashSet, VecDeque};
use std::net::{IpAddr, Ipv6Addr};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tokio::sync::Semaphore;

use crate::error::ApiError;

/// Runs solves on blocking threads, a few at a time and for a limited time.
pub struct SolvePool {
    slots: Arc<Semaphore>,
    limit: Duration,
    solving: Arc<Mutex<HashSet<IpAddr>>>,
}

/// One visitor's turn to solve. Dropping it lets them solve again.
pub struct Turn {
    visitor: IpAddr,
    solving: Arc<Mutex<HashSet<IpAddr>>>,
}

impl Drop for Turn {
    fn drop(&mut self) {
        self.solving.lock().unwrap_or_else(PoisonError::into_inner).remove(&self.visitor);
    }
}

/// One IPv6 visitor usually owns a whole /64, so those addresses count as one.
pub fn network(address: IpAddr) -> IpAddr {
    match address.to_canonical() {
        IpAddr::V6(v6) => Ipv6Addr::from_bits(v6.to_bits() & (u128::MAX << 64)).into(),
        v4 => v4,
    }
}

/// Stops a solve when its visitor has gone.
struct StopOnDrop(Arc<AtomicBool>);

impl Drop for StopOnDrop {
    fn drop(&mut self) {
        self.0.store(true, Ordering::Relaxed);
    }
}

impl SolvePool {
    pub fn new(workers: usize, limit: Duration) -> Self {
        Self { slots: Arc::new(Semaphore::new(workers)), limit, solving: Arc::default() }
    }

    /// Each visitor solves one thing at a time, so nobody can hold every slot alone.
    pub fn turn(&self, visitor: IpAddr) -> Result<Turn, ApiError> {
        let mut solving = self.solving.lock().unwrap_or_else(PoisonError::into_inner);
        if !solving.insert(visitor) {
            return Err(ApiError::Busy);
        }
        Ok(Turn { visitor, solving: self.solving.clone() })
    }

    /// `work` receives a check that turns false when it should stop.
    pub async fn run<T: Send + 'static>(
        &self,
        work: impl FnOnce(&dyn Fn() -> bool) -> T + Send + 'static,
    ) -> Result<T, ApiError> {
        let slot = self.slots.clone().try_acquire_owned().map_err(|_| ApiError::Busy)?;
        let stopped = Arc::new(AtomicBool::new(false));
        let _guard = StopOnDrop(stopped.clone());
        let deadline = Instant::now() + self.limit;
        tokio::task::spawn_blocking(move || {
            let _slot = slot;
            work(&|| !stopped.load(Ordering::Relaxed) && Instant::now() < deadline)
        })
        .await
        .map_err(|_| ApiError::Internal)
    }
}

const HOUR: Duration = Duration::from_secs(3600);
const QUESTIONS_PER_HOUR: usize = 5;

/// Counts questions in memory only. A restart forgets them.
pub struct QuestionLimits {
    per_day: u32,
    visitors: Mutex<HashMap<IpAddr, VecDeque<Instant>>>,
    /// Day number and model answers started that day.
    today: Mutex<(u64, u32)>,
}

impl QuestionLimits {
    pub fn new(per_day: u32) -> Self {
        Self { per_day, visitors: Mutex::default(), today: Mutex::default() }
    }

    pub fn admit(&self, visitor: IpAddr) -> Result<(), ApiError> {
        let now = Instant::now();
        let mut visitors = self.visitors.lock().unwrap_or_else(PoisonError::into_inner);
        visitors.retain(|_, asked| {
            asked.retain(|at| now.duration_since(*at) < HOUR);
            !asked.is_empty()
        });
        let asked = visitors.entry(visitor).or_default();
        if asked.len() >= QUESTIONS_PER_HOUR {
            let wait = HOUR.saturating_sub(now.duration_since(asked[0]));
            return Err(ApiError::QuestionLimit(wait.as_secs().max(1)));
        }
        asked.push_back(now);
        Ok(())
    }

    /// Takes one of today's model answers, if any are left.
    pub fn take_model_answer(&self) -> bool {
        let seconds = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
        let day = seconds / 86_400;
        let mut today = self.today.lock().unwrap_or_else(PoisonError::into_inner);
        if today.0 != day {
            *today = (day, 0);
        }
        let left = today.1 < self.per_day;
        today.1 += u32::from(left);
        left
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seen(address: &str) -> IpAddr {
        network(address.parse().unwrap())
    }

    #[test]
    fn an_ipv6_visitor_cannot_rotate_addresses() {
        assert_eq!(seen("2001:db8:1:2::1"), seen("2001:db8:1:2:ffff::9"));
        assert_ne!(seen("2001:db8:1:2::1"), seen("2001:db8:1:3::1"));
        assert_eq!(seen("::ffff:203.0.113.7"), seen("203.0.113.7"));
        assert_ne!(seen("203.0.113.7"), seen("203.0.113.8"));
    }

    #[test]
    fn a_visitor_solves_one_thing_at_a_time() {
        let pool = SolvePool::new(2, HOUR);
        let turn = pool.turn(seen("203.0.113.7")).unwrap();
        assert!(matches!(pool.turn(seen("203.0.113.7")), Err(ApiError::Busy)));
        assert!(pool.turn(seen("203.0.113.8")).is_ok());
        drop(turn);
        assert!(pool.turn(seen("203.0.113.7")).is_ok());
    }
}
