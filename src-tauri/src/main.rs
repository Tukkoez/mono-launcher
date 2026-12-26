#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod accounts;
mod boost;
mod cache;
mod clientpack;
mod content;
mod friends;
mod fsutil;
mod instances;
mod launch;
mod modpack;
mod modrinth;
mod net;
mod news;
mod open;
mod paths;
mod settings;
mod updates;
mod versions;
mod world;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                                                                                
                                                                           
                let _ = webview.window().show();
            }
        })
        .manage(accounts::Sessions::default())
        .manage(accounts::SignInFlow::default())
        .manage(updates::Updating::default())
        .manage(launch::Running::default())
        .manage(world::ModControl::default())
        .setup(|app| {
            accounts::migrate_legacy_profiles(app.handle());
            accounts::restore_session(app.handle());
                                                                               
                                                                               
                                         
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(1600));
                if let Some(window) = tauri::Manager::get_webview_window(&handle, "main") {
                    let _ = window.show();
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            instances::list_instances,
            instances::create_instance,
            instances::update_instance,
            instances::duplicate_instance,
            instances::delete_instance,
            settings::get_settings,
            settings::save_settings,
            updates::check_update,
            updates::install_update,
            updates::restart_app,
            accounts::bootstrap,
            accounts::list_accounts,
            accounts::refresh_account_profile,
            accounts::logout_account,
            accounts::remove_account,
            accounts::google_sign_in,
            accounts::cancel_google_sign_in,
            accounts::update_minecraft_name,
            accounts::get_account_skin,
            accounts::get_public_skin,
            accounts::set_account_skin,
            accounts::remove_account_skin,
            accounts::get_account_cape,
            accounts::get_public_cape,
            accounts::set_account_cape,
            accounts::remove_account_cape,
            accounts::sync_active_skin,
            instances::open_instance_folder,
            friends::list_friends,
            friends::request_friend,
            friends::accept_friend,
            friends::remove_friend,
            friends::list_messages,
            friends::send_message,
            friends::mark_messages_read,
            friends::unread_messages,
            world::world_status,
            world::host_world,
            world::join_world,
            world::stop_world,
            boost::optimize_instance,
            modpack::optimized_pack_info,
            modpack::create_optimized_modpack,
            launch::launch_game,
            launch::stop_game,
            launch::running_instances,
            open::open_url,
            versions::minecraft_versions,
            news::minecraft_news,
            content::import_instance,
            content::export_instance,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Mono Launcher");
}
