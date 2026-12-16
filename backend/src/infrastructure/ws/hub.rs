use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
};
use tokio::sync::{mpsc, RwLock};
use uuid::Uuid;

pub const CLIENT_OUTBOUND_BUFFER: usize = 64;

type RoomClientsMap = HashMap<String, HashMap<Uuid, mpsc::Sender<String>>>;

/// Local WebSocket hub with zero dependencies on `crate::presentation`.
/// Uses bounded per-client channels (`64`) to prevent slow-consumer OOM.
#[derive(Clone, Default)]
pub struct LocalWsHub {
    rooms: Arc<RwLock<RoomClientsMap>>,
}

impl LocalWsHub {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_client_channel(&self) -> (mpsc::Sender<String>, mpsc::Receiver<String>) {
        mpsc::channel(CLIENT_OUTBOUND_BUFFER)
    }

    pub async fn join_room(&self, room_id: &str, client_id: Uuid, tx: mpsc::Sender<String>) {
        let mut rooms = self.rooms.write().await;
        rooms
            .entry(room_id.to_string())
            .or_default()
            .insert(client_id, tx);
    }

    pub async fn leave_all(&self, client_id: Uuid, joined: &HashSet<String>) {
        let mut rooms = self.rooms.write().await;
        for room_id in joined {
            if let Some(clients) = rooms.get_mut(room_id) {
                clients.remove(&client_id);
                if clients.is_empty() {
                    rooms.remove(room_id);
                }
            }
        }
    }

    pub async fn fanout_local(&self, room_id: &str, raw_json: &str) {
        let senders: Vec<(Uuid, mpsc::Sender<String>)> = {
            let rooms = self.rooms.read().await;
            rooms
                .get(room_id)
                .map(|clients| clients.iter().map(|(id, tx)| (*id, tx.clone())).collect())
                .unwrap_or_default()
        };

        let mut dead_clients = Vec::new();
        for (cid, tx) in senders {
            match tx.try_send(raw_json.to_string()) {
                Ok(()) => {}
                Err(mpsc::error::TrySendError::Full(_)) => {
                    tracing::warn!(
                        client_id = %cid,
                        room_id,
                        "Dropping WS frame for slow consumer"
                    );
                }
                Err(mpsc::error::TrySendError::Closed(_)) => {
                    dead_clients.push(cid);
                }
            }
        }

        if !dead_clients.is_empty() {
            let mut rooms = self.rooms.write().await;
            if let Some(clients) = rooms.get_mut(room_id) {
                for cid in dead_clients {
                    clients.remove(&cid);
                }
                if clients.is_empty() {
                    rooms.remove(room_id);
                }
            }
        }
    }
}
