use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
};
use serde::Deserialize;
use std::{collections::HashSet, sync::atomic::Ordering, time::Duration};
use tokio::sync::mpsc::error::TrySendError;
use uuid::Uuid;

use crate::presentation::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClientWsFrame {
    #[serde(rename = "type")]
    frame_type: Option<String>,
    conversation_id: Option<String>,
    token: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct WsConnectQuery {
    pub session: Option<String>,
}

/// WebSocket upgrade handler (OAuth 2.1 compliant: never reads bearer tokens from query strings).
pub async fn ws_handler(
    ws: WebSocketUpgrade,
    headers: HeaderMap,
    Query(query): Query<WsConnectQuery>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    if state.config.app_env == "production" && !state.config.cors_allowed_origins.is_empty() {
        if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            let trimmed = origin.trim();
            if !state
                .config
                .cors_allowed_origins
                .iter()
                .any(|o| o.eq_ignore_ascii_case(trimmed))
            {
                return StatusCode::FORBIDDEN.into_response();
            }
        }
    }

    let header_token_uid = if let Some(claims) = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(str::trim)
        .and_then(|t| state.decode_jwt_claims(t))
    {
        if state
            .verify_active_token_version(&claims.sub, Some(claims.ver))
            .await
            .is_ok()
        {
            Some(claims.sub)
        } else {
            None
        }
    } else {
        None
    };

    let user_id_hint = header_token_uid.or_else(|| {
        if state.config.allow_demo_session {
            query
                .session
                .as_deref()
                .map(crate::domain::validators::sanitize_session_key)
        } else {
            None
        }
    });

    ws.on_upgrade(move |socket| handle_socket(socket, state, user_id_hint))
        .into_response()
}

async fn handle_socket(mut socket: WebSocket, state: AppState, mut user_id_hint: Option<String>) {
    let client_id = Uuid::new_v4();
    let (tx, mut rx) = state.ws_hub.create_client_channel();
    let mut joined_rooms = HashSet::new();
    let mut heartbeat = tokio::time::interval(Duration::from_secs(30));
    let auth_deadline = tokio::time::Instant::now() + Duration::from_secs(30);

    loop {
        if state.shutting_down.load(Ordering::Acquire) {
            let _ = socket.send(Message::Close(None)).await;
            break;
        }

        let enforce_auth_timeout = !state.config.allow_demo_session && user_id_hint.is_none();

        tokio::select! {
            _ = tokio::time::sleep_until(auth_deadline), if enforce_auth_timeout => {
                let _ = socket.send(Message::Close(None)).await;
                break;
            }
            _ = heartbeat.tick() => {
                if state.shutting_down.load(Ordering::Acquire) {
                    let _ = socket.send(Message::Close(None)).await;
                    break;
                }
                if socket.send(Message::Ping(vec![])).await.is_err() {
                    break;
                }
            }
            outbound = rx.recv() => {
                match outbound {
                    Some(text) => {
                        if socket.send(Message::Text(text)).await.is_err() {
                            break;
                        }
                    }
                    None => break,
                }
            }
            inbound = socket.recv() => {
                match inbound {
                    Some(Ok(Message::Text(text))) => {
                        if let Ok(frame) = serde_json::from_str::<ClientWsFrame>(&text) {
                            if frame.frame_type.as_deref() == Some("auth") {
                                if let Some(tok) = frame.token.as_deref() {
                                    if let Some(claims) = state.decode_jwt_claims(tok) {
                                        if state
                                            .verify_active_token_version(
                                                &claims.sub,
                                                Some(claims.ver),
                                            )
                                            .await
                                            .is_ok()
                                        {
                                            user_id_hint = Some(claims.sub);
                                            if let Err(TrySendError::Closed(_)) =
                                                tx.try_send(serde_json::json!({ "type": "auth:ok" }).to_string())
                                            {
                                                break;
                                            }
                                        }
                                    }
                                }
                            } else if frame.frame_type.as_deref() == Some("room:join") {
                                if let Some(conv_id) = frame.conversation_id {
                                    let room_id: String = conv_id.chars().take(128).collect();
                                    let allowed = if let Some(ref uid) = user_id_hint {
                                        state
                                            .is_conversation_participant(&room_id, uid)
                                            .await
                                            .unwrap_or(false)
                                    } else {
                                        state.config.allow_demo_session
                                    };

                                    if allowed {
                                        state.ws_hub.join_room(&room_id, client_id, tx.clone()).await;
                                        joined_rooms.insert(room_id.clone());
                                        let ack = serde_json::json!({
                                            "type": "room:joined",
                                            "conversationId": room_id
                                        })
                                        .to_string();
                                        let _ = tx.try_send(ack);
                                    }
                                }
                            }
                        }
                    }
                    Some(Ok(Message::Ping(data))) => {
                        let _ = socket.send(Message::Pong(data)).await;
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }

    state.ws_hub.leave_all(client_id, &joined_rooms).await;
}
