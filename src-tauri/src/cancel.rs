use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

struct ActiveCalculation {
    calc_id: u64,
    cancel_flag: Arc<AtomicBool>,
}

#[derive(Default)]
struct CancelTracker {
    active: Option<ActiveCalculation>,
    highest_registered_id: u64,
    pending_cancellations: HashSet<u64>,
}

#[derive(Default)]
pub struct HashCancelState(Mutex<CancelTracker>);

impl HashCancelState {
    pub fn register(&self, calc_id: u64) -> Result<Option<Arc<AtomicBool>>, String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Failed to acquire cancellation lock".to_string())?;

        if guard.pending_cancellations.remove(&calc_id) || calc_id <= guard.highest_registered_id {
            return Ok(None);
        }

        guard.highest_registered_id = calc_id;
        guard.pending_cancellations.retain(|&id| id > calc_id);

        let cancel_flag = Arc::new(AtomicBool::new(false));
        if let Some(previous) = guard.active.replace(ActiveCalculation {
            calc_id,
            cancel_flag: Arc::clone(&cancel_flag),
        }) {
            previous.cancel_flag.store(true, Ordering::Relaxed);
        }
        Ok(Some(cancel_flag))
    }

    pub fn cancel(&self, calc_id: Option<u64>) -> Result<(), String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Failed to acquire cancellation lock".to_string())?;

        match calc_id {
            Some(id) => {
                if let Some(active) = guard.active.as_ref()
                    && active.calc_id == id
                {
                    active.cancel_flag.store(true, Ordering::Relaxed);
                } else if id > guard.highest_registered_id {
                    guard.pending_cancellations.insert(id);
                }
            }
            None => {
                if let Some(active) = guard.active.as_ref() {
                    active.cancel_flag.store(true, Ordering::Relaxed);
                }
            }
        }
        Ok(())
    }

    pub fn clear_if_same(&self, cancel_flag: &Arc<AtomicBool>) {
        if let Ok(mut guard) = self.0.lock()
            && guard
                .active
                .as_ref()
                .is_some_and(|active| Arc::ptr_eq(&active.cancel_flag, cancel_flag))
        {
            guard.active = None;
        }
    }

    pub fn reset(&self) -> Result<(), String> {
        let mut guard = self
            .0
            .lock()
            .map_err(|_| "Failed to acquire cancellation lock".to_string())?;
        if let Some(active) = guard.active.take() {
            active.cancel_flag.store(true, Ordering::Relaxed);
        }
        guard.highest_registered_id = 0;
        guard.pending_cancellations.clear();
        Ok(())
    }
}

#[derive(Default)]
pub struct FileHashCancelState(pub HashCancelState);

#[derive(Default)]
pub struct FilesHashCancelState(pub HashCancelState);

#[derive(Default)]
pub struct TextHashCancelState(pub HashCancelState);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancel_state_handles_stale_pre_cancelled_and_out_of_order_ids() {
        let state = HashCancelState::default();

        // Cancel before register must prevent registration from starting.
        state.cancel(Some(1)).unwrap();
        assert!(state.register(1).unwrap().is_none());

        let second = state.register(2).unwrap().expect("id 2 should register");
        assert!(!second.load(Ordering::Relaxed));

        // Out-of-order stale registration must not clobber newer active calculation.
        assert!(state.register(1).unwrap().is_none());
        assert!(!second.load(Ordering::Relaxed));

        let third = state.register(3).unwrap().expect("id 3 should register");
        assert!(second.load(Ordering::Relaxed));
        assert!(!third.load(Ordering::Relaxed));

        // Stale cancel must not affect newer calculation.
        state.cancel(Some(2)).unwrap();
        assert!(!third.load(Ordering::Relaxed));

        state.cancel(Some(3)).unwrap();
        assert!(third.load(Ordering::Relaxed));

        state.clear_if_same(&second);
        let fourth = state.register(4).unwrap().expect("id 4 should register");
        assert!(!fourth.load(Ordering::Relaxed));
        state.cancel(None).unwrap();
        assert!(fourth.load(Ordering::Relaxed));
        state.clear_if_same(&fourth);
    }

    #[test]
    fn cancel_state_reset_cancels_active_and_restarts_ids() {
        let state = HashCancelState::default();

        let active = state.register(5).unwrap().expect("id 5 should register");
        state.cancel(Some(9)).unwrap();
        assert!(!active.load(Ordering::Relaxed));

        state.reset().unwrap();
        assert!(active.load(Ordering::Relaxed));

        // IDs starting back at 1 must register cleanly after reset.
        let restarted = state
            .register(1)
            .unwrap()
            .expect("id 1 should register after reset");
        assert!(!restarted.load(Ordering::Relaxed));

        // Previously pending cancellations must not carry over across reset.
        let ninth = state
            .register(9)
            .unwrap()
            .expect("id 9 should register after reset");
        assert!(restarted.load(Ordering::Relaxed));
        assert!(!ninth.load(Ordering::Relaxed));
    }
}
