use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tokio::sync::Semaphore;

use crate::error::ApiError;

/// Runs solves on blocking threads, a few at a time and for a limited time.
pub struct SolvePool {
    slots: Arc<Semaphore>,
    limit: Duration,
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
        Self { slots: Arc::new(Semaphore::new(workers)), limit }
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
