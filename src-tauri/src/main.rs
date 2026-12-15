#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod accounts;
mod boost;
mod cache;
mod content;
mod csl;
mod dedupe;
mod fsutil;
mod instances;
mod launch;
mod modrinth;
mod net;
mod news;
mod open;
mod paths;
mod profile;
mod settings;
mod skinshare;
mod updates;
mod versions;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(launch::Running::default())
        .invoke_handler(tauri::generate_handler![
            instances::list_instances,
            instances::create_instance,
            instances::update_instance,
            instances::duplicate_instance,
            instances::delete_instance,
            dedupe::check_download,
            dedupe::record_download,
            csl::sync_csl,
            profile::save_profile_skin,
            profile::read_profile_skin,
            profile::save_profile_cape,
            profile::read_profile_cape,
            settings::get_settings,
            settings::save_settings,
            skinshare::share_skin,
            updates::check_update,
            accounts::list_accounts,
            accounts::add_offline_account,
            accounts::set_active_account,
            accounts::change_account_password,
            accounts::remove_account,
            boost::optimize_instance,
            launch::launch_game,
            launch::stop_game,
            launch::running_instances,
            open::open_url,
            versions::minecraft_versions,
            news::minecraft_news,
            modrinth::modrinth_search,
            modrinth::modrinth_versions,
            modrinth::resolve_modrinth,
            content::install_content,
            content::list_installed,
            content::remove_content,
            content::install_mrpack,
            content::import_instance,
            content::export_instance,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Mono Launcher");
}
