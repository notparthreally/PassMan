function pick() {
  pywebview.api.set_books_dir(prompt("Books folder path"));
}

function cred() {
  pywebview.api.create_credential_book(prompt("Book name"), prompt("Password"));
}

function drop() {
  pywebview.api.create_dead_drop(
    prompt("Drop name"),
    prompt("Message"),
    prompt("Password"),
  );
}

function nuke() {
  if (confirm("DESTROY ALL BOOKS?")) {
    pywebview.api.nuke();
  }
}
