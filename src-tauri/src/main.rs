#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod accounts;
mod boost;
mod cache;
mod content;
mod csl;
mod friends;
mod fsutil;
mod instances;
mod launch;
mod net;
mod news;
mod open;
mod paths;
mod profile;
mod settings;
mod skinshare;
mod updates;
mod versions;
mod world;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(accounts::Sessions::default())
        .manage(updates::Updating::default())
        .manage(launch::Running::default())
        .manage(world::MonoControl::default())
        .setup(|app| {
            accounts::migrate_legacy_profiles(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            instances::list_instances,
            instances::create_instance,
            instances::update_instance,
            instances::duplicate_instance,
            instances::delete_instance,
            csl::sync_csl,
            profile::save_profile_skin,
            profile::read_profile_skin,
            profile::save_profile_cape,
            profile::read_profile_cape,
            settings::get_settings,
            settings::save_settings,
            skinshare::share_skin,
            updates::check_update,
            updates::install_update,
            updates::restart_app,
            accounts::list_accounts,
            accounts::register_account,
            accounts::login_account,
            accounts::set_active_account,
            accounts::logout_account,
            accounts::change_account_password,
            accounts::remove_account,
            accounts::google_sign_in,
            friends::list_friends,
            friends::request_friend,
            friends::accept_friend,
            friends::decline_friend,
            friends::remove_friend,
            friends::get_friend_presence,
            friends::set_friend_presence,
            friends::list_messages,
            friends::send_message,
            friends::mark_messages_read,
            friends::unread_messages,
            world::world_status,
            world::host_world,
            world::join_world,
            world::stop_world,
            boost::optimize_instance,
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
