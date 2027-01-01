;;; rattle-mode.el --- Rattle and AnTT with rtly through Eglot -*- lexical-binding: t; -*-

;; Author: Rattlery <info@rattlery.dev>
;; Version: 0.1.0
;; Package-Requires: ((emacs "31.1"))
;; Keywords: languages
;; URL: https://github.com/rattlery/editors
;; SPDX-License-Identifier: Apache-2.0

;;; Commentary:

;; Modes for Rattle, AnTT and rtly.toml.  Eglot talks to `rtly lsp'.
;; Goals, packages and the other views of rtly open in buffers.

;;; Code:

(require 'cl-lib)
(require 'compile)
(require 'conf-mode)
(require 'eglot)
(require 'project)
(require 'seq)

(defgroup rattle nil
  "Rattle and AnTT."
  :group 'languages)

(defcustom rattle-rtly "rtly"
  "The rtly program."
  :type 'string)

(defcustom rattle-server-settings nil
  "Settings for the server, such as (:language \"off\")."
  :type 'plist)

(defconst rattle--roots
  '("rtly.toml" "rattlery.json" "antt-project.json" "MODULE.bazel")
  "Files that mark a project.")

(defconst rattle--keywords
  '("as" "async" "await" "break" "const" "continue" "do" "dyn" "else" "ensures"
    "enum" "extern" "final" "finally" "fn" "for" "ghost" "if" "impl" "in" "let"
    "loop" "match" "mod" "move" "mut" "pub" "ref" "requires" "return" "self"
    "static" "struct" "super" "trait" "try" "type" "union" "unsafe" "use"
    "where" "while" "yield")
  "Words of Rattle.")

(defvar rattle-mode-syntax-table
  (let ((table (make-syntax-table)))
    (modify-syntax-entry ?/ ". 124b" table)
    (modify-syntax-entry ?* ". 23n" table)
    (modify-syntax-entry ?\n "> b" table)
    (modify-syntax-entry ?' "." table)
    (modify-syntax-entry ?_ "_" table)
    table)
  "Syntax of Rattle.")

(defvar antt-mode-syntax-table
  (let ((table (make-syntax-table)))
    (modify-syntax-entry ?{ "(}1nb" table)
    (modify-syntax-entry ?} "){4nb" table)
    (modify-syntax-entry ?- "_ 123" table)
    (modify-syntax-entry ?\n ">" table)
    (modify-syntax-entry ?' "_" table)
    table)
  "Syntax of AnTT.")

(defun rattle-indent-line ()
  "Indent by the depth of brackets."
  (interactive)
  (let* ((depth (car (save-excursion (syntax-ppss (line-beginning-position)))))
         (closing (save-excursion
                    (back-to-indentation)
                    (looking-at-p "[])}]")))
         (column (* 4 (max 0 (if closing (1- depth) depth)))))
    (if (<= (current-column) (current-indentation))
        (indent-line-to column)
      (save-excursion (indent-line-to column)))))

;;;###autoload
(define-derived-mode rattle-mode prog-mode "Rattle"
  "Mode for Rattle."
  (setq-local comment-start "// "
              comment-end ""
              indent-tabs-mode nil
              indent-line-function #'rattle-indent-line
              font-lock-defaults
              `(((,(regexp-opt rattle--keywords 'symbols) . font-lock-keyword-face)
                 ("\\_<fn\\s-+\\(\\(?:\\sw\\|\\s_\\)+\\)" 1 font-lock-function-name-face)
                 ("\\_<[A-Z][A-Za-z0-9]*\\_>" . font-lock-type-face)))))

;;;###autoload
(define-derived-mode antt-mode prog-mode "AnTT"
  "Mode for AnTT."
  (setq-local comment-start "-- "
              comment-end ""
              indent-tabs-mode nil
              font-lock-defaults '(nil)))

;;;###autoload
(define-derived-mode rattle-toml-mode conf-toml-mode "rtly.toml"
  "Mode for rtly.toml.")

;;;###autoload
(add-to-list 'auto-mode-alist '("\\.rt\\'" . rattle-mode))
;;;###autoload
(add-to-list 'auto-mode-alist '("\\.antt\\'" . antt-mode))
;;;###autoload
(add-to-list 'auto-mode-alist '("/rtly\\.toml\\'" . rattle-toml-mode))

(put 'rattle-mode 'eglot-language-id "rattle")
(put 'antt-mode 'eglot-language-id "antt")
(put 'rattle-toml-mode 'eglot-language-id "toml")

(defun rattle--contact (&rest _)
  "The command that starts the server."
  (append (list rattle-rtly "lsp")
          (and rattle-server-settings
               (list :initializationOptions rattle-server-settings))))

(add-to-list 'eglot-server-programs
             (cons '(rattle-mode antt-mode rattle-toml-mode) #'rattle--contact))

(defun rattle--root (dir)
  "The project folder above DIR."
  (locate-dominating-file
   dir (lambda (folder)
         (seq-some (lambda (name) (file-exists-p (expand-file-name name folder)))
                   rattle--roots))))

(defun rattle-project-find (dir)
  "Find the Rattle project of DIR, for `project-find-functions'."
  (when (derived-mode-p 'rattle-mode 'antt-mode 'rattle-toml-mode)
    (when-let* ((root (rattle--root dir)))
      (cons 'rattle root))))

(cl-defmethod project-root ((project (head rattle)))
  "The folder of PROJECT."
  (cdr project))

(add-hook 'project-find-functions #'rattle-project-find -10)

(defvar-local rattle--server nil
  "The server that a view buffer asks.")

(defvar-local rattle--ask nil
  "What a view buffer shows.")

(defvar-local rattle--expanded nil
  "The nodes whose children a view buffer shows.")

(defun rattle--server ()
  "The server for this buffer."
  (or rattle--server
      (eglot-current-server)
      (user-error "No rtly here: run M-x eglot in a Rattle file")))

(defun rattle--folder ()
  "The project folder of this buffer."
  (expand-file-name
   (or (rattle--root default-directory) default-directory)))

;;; Check, build and test

(add-to-list 'compilation-error-regexp-alist-alist
             '(rattle
               "^\\(?:error\\|\\(warning\\)\\)\\(?:\\[[^]\n]*\\]\\)?: .*\n[ \t]*--> \\([^:\n]+\\):\\([0-9]+\\):\\([0-9]+\\)"
               2 3 4 (1) 2))
(add-to-list 'compilation-error-regexp-alist 'rattle)

(defun rattle--compile (folder &rest args)
  "Run rtly with ARGS in FOLDER."
  (let ((default-directory (file-name-as-directory folder)))
    (compile (mapconcat #'shell-quote-argument (cons rattle-rtly args) " "))))

(defun rattle-check ()
  "Run rtly check."
  (interactive)
  (rattle--compile (rattle--folder) "check"))

(defun rattle-build ()
  "Run rtly build."
  (interactive)
  (rattle--compile (rattle--folder) "build"))

(defun rattle-test ()
  "Run rtly test."
  (interactive)
  (rattle--compile (rattle--folder) "test"))

;;; Views

(define-derived-mode rattle-view-mode special-mode "Rattle view"
  "Mode for the views of rtly."
  (setq-local revert-buffer-function (lambda (&rest _) (rattle--draw))))

(defun rattle--open (place)
  "Show PLACE, an LSP location."
  (let ((uri (plist-get place :uri)))
    (unless (string-prefix-p "file:" uri)
      (user-error "Not a file: %s" uri))
    (find-file-other-window (eglot-uri-to-path uri))
    (goto-char (car (eglot-range-region (plist-get place :range))))))

(defun rattle--act (server act)
  "Ask SERVER for ACT of a view."
  (let ((command (plist-get act :command))
        (question (plist-get act :ask))
        (args (plist-get act :args)))
    (unless (string-prefix-p "rattlery." command)
      (user-error "Not a command of rtly: %s" command))
    (when (or (not question) (yes-or-no-p (concat question " ")))
      (eglot-execute server (list :command command
                                  :arguments (if args (vector args) []))))))

(defun rattle--button (label action &optional tip)
  "Insert a button with LABEL that calls ACTION, with TIP."
  (insert-text-button label
                      'follow-link t
                      'help-echo tip
                      'action (lambda (_) (funcall action))))

(defun rattle--node (node depth)
  "Insert NODE of a view at DEPTH."
  (let ((pad (make-string (* 2 depth) ?\s))
        (id (plist-get node :id))
        (place (plist-get node :open))
        (detail (plist-get node :detail))
        (tip (plist-get node :tip))
        (server rattle--server))
    (insert pad)
    (if place
        (rattle--button (plist-get node :label) (lambda () (rattle--open place)) tip)
      (insert (propertize (plist-get node :label) 'help-echo tip)))
    (when detail
      (insert "  " (propertize detail 'face 'shadow)))
    (seq-doseq (act (plist-get node :acts))
      (insert "  ")
      (rattle--button (format "[%s]" (plist-get act :title))
                      (lambda () (rattle--act server act))))
    (insert "\n")
    (seq-doseq (child (plist-get node :children))
      (rattle--node child (1+ depth)))
    (when (eq (plist-get node :more) t)
      (if (member id rattle--expanded)
          (seq-doseq (child (plist-get (rattle--page (list :node id)) :nodes))
            (rattle--node child (1+ depth)))
        (insert pad "  ")
        (rattle--button "more" (lambda ()
                                 (push id rattle--expanded)
                                 (rattle--draw)))
        (insert "\n")))))

(defun rattle--page (&optional more)
  "Ask for the view of this buffer, with MORE in the question."
  (jsonrpc-request rattle--server :rattlery/view
                   (append more rattle--ask) :timeout 60))

(defun rattle--draw ()
  "Fill this view buffer."
  (let ((page (rattle--page))
        (line (line-number-at-pos))
        (inhibit-read-only t))
    (erase-buffer)
    (insert (propertize (plist-get page :title) 'face 'bold) "\n\n")
    (when-let* ((text (plist-get page :markdown)))
      (insert text "\n\n"))
    (seq-doseq (node (plist-get page :nodes))
      (rattle--node node 0))
    (when-let* ((at (plist-get page :asOf)))
      (insert "\nAs of " at "\n"))
    (goto-char (point-min))
    (forward-line (1- line))))

(defun rattle--show (ask)
  "Show the view that ASK names in its own buffer."
  (let* ((server (rattle--server))
         (folder (rattle--folder))
         (uri (or (plist-get ask :uri)
                  (and buffer-file-name (eglot-path-to-uri buffer-file-name))
                  (plist-get rattle--ask :uri)))
         (buffer (get-buffer-create (format "*rattle %s*" (plist-get ask :id)))))
    (with-current-buffer buffer
      (unless (derived-mode-p 'rattle-view-mode)
        (rattle-view-mode))
      (setq default-directory folder
            rattle--server server
            rattle--ask (append (and uri (list :uri uri))
                                (cl-loop for (key value) on ask by #'cddr
                                         unless (eq key :uri)
                                         append (list key value))))
      (rattle--draw))
    (display-buffer buffer)
    buffer))

(defun rattle-view (id)
  "Show the view ID of rtly."
  (interactive
   (list (completing-read "View: " '("project" "packages" "contracts" "promises"
                                     "modules" "publish" "record")
                          nil t)))
  (rattle--show (list :id id)))

(defun rattle-packages ()
  "Show the packages of the project."
  (interactive)
  (rattle--show '(:id "packages")))

(defun rattle-goals ()
  "Show the goals at point."
  (interactive)
  (eglot--signal-textDocument/didChange)
  (rattle--show (list :id "goals" :position (eglot--pos-to-lsp-position))))

(defun rattle--refresh (id)
  "Draw every view buffer that shows ID again."
  (dolist (buffer (buffer-list))
    (with-current-buffer buffer
      (when (and rattle--ask (equal (plist-get rattle--ask :id) id))
        (rattle--draw)))))

(cl-defmethod eglot-handle-notification
  (_server (_method (eql rattlery/viewChanged)) &key id &allow-other-keys)
  "Draw the view ID again."
  (run-at-time 0 nil #'rattle--refresh id))

;;; Commands

(defconst rattle--server-commands
  '("search" "searchContracts" "add" "remove" "update" "audit" "fetch" "verify"
    "check" "stopCheck" "trustFolder" "conditions" "comparePromises"
    "newProject" "toolchainInstall" "toolchainPin" "doctor" "sbom" "vendor"
    "cacheClean" "login" "loginOpen" "logout" "dryRun" "ciPreview" "ciWrite")
  "Commands of the server.")

(defun rattle-server-command (name)
  "Run the server command NAME."
  (interactive
   (list (completing-read "rtly: " rattle--server-commands nil t)))
  (let ((args (list :folder (eglot-path-to-uri (rattle--folder)))))
    (cond ((member name '("search" "searchContracts"))
           (setq args (append args (list :query (read-string "Search: ")))))
          ((member name '("add" "remove"))
           (setq args (append args (list :packages (vector (read-string "Package: ")))))))
    (let ((reply (eglot-execute
                  (rattle--server)
                  (list :command (concat "rattlery.server." name)
                        :arguments (vector args)))))
      (when (called-interactively-p 'interactive)
        (message "%S" reply))
      reply)))

(defun rattle-code-lens ()
  "Run a code lens of this file, those of this line first."
  (interactive)
  (eglot--signal-textDocument/didChange)
  (let* ((server (rattle--server))
         (here (1- (line-number-at-pos)))
         (found (seq-filter
                 (lambda (lens) (plist-get lens :command))
                 (jsonrpc-request
                  server :textDocument/codeLens
                  (list :textDocument
                        (list :uri (eglot-path-to-uri buffer-file-name))))))
         (line (lambda (lens)
                 (plist-get (plist-get (plist-get lens :range) :start) :line)))
         (near (seq-filter (lambda (lens) (= (funcall line lens) here)) found))
         (choices (mapcar (lambda (lens)
                            (cons (format "%d: %s" (1+ (funcall line lens))
                                          (plist-get (plist-get lens :command) :title))
                                  (plist-get lens :command)))
                          (or near found))))
    (unless choices
      (user-error "No code lens here"))
    (let ((pick (completing-read "Lens: " choices nil t)))
      (eglot-execute server (copy-sequence (cdr (assoc pick choices)))))))

(defun rattle--job (job asked)
  "Run rtly JOB for the lens that ASKED."
  (let* ((target (plist-get asked :target))
         (folder (eglot-uri-to-path (plist-get asked :folder))))
    (if (equal job "test")
        (rattle--compile folder job "--" target)
      (rattle--compile folder job "--bin"
                       (car (last (split-string target ":")))))))

(defun rattle--client-command (command argument)
  "Do the editor's part of COMMAND with ARGUMENT, or return nil."
  (pcase command
    ("rattlery.run" (rattle--job "run" argument) t)
    ("rattlery.build" (rattle--job "build" argument) t)
    ("rattlery.runTests" (rattle--job "test" argument) t)
    ((or "rattlery.showGoals" "rattlery.pinGoals") (rattle-goals) t)
    ("rattlery.openPage" (rattle--show argument) t)
    ("rattlery.addPackage" (rattle-server-command "add") t)
    ("rattlery.copyGoal" (kill-new argument) t)))

(cl-defmethod eglot-execute :around (_server action)
  "Do the commands of rtly that an editor does itself, from ACTION."
  (let ((command (plist-get action :command))
        (arguments (plist-get action :arguments)))
    (unless (and (stringp command)
                 (rattle--client-command
                  command (and (> (length arguments) 0) (elt arguments 0))))
      (let ((reply (cl-call-next-method)))
        (when-let* (((consp reply))
                    (failure (plist-get reply :error)))
          (message "rtly: %s" (plist-get failure :message)))
        reply))))

(provide 'rattle-mode)
;;; rattle-mode.el ends here
