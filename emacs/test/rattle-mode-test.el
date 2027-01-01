;;; rattle-mode-test.el --- Tests of rattle-mode -*- lexical-binding: t; -*-

;;; Commentary:

;; RATTLE_PROJECT names a copy of tests/projects/colours with its packages.

;;; Code:

(require 'ert)
(require 'rattle-mode)

(defmacro rattle-test-in (name text &rest body)
  "Run BODY in a buffer that visits a new file NAME with TEXT."
  (declare (indent 2))
  `(let* ((folder (make-temp-file "rattle" t))
          (path (expand-file-name ,name folder)))
     (write-region ,text nil path)
     (with-current-buffer (find-file-noselect path)
       ,@body)))

(defun rattle-test-wait (ready)
  "Call READY until it returns non-nil, for a minute at most."
  (let ((end (time-add nil 60))
        found)
    (while (and (not (setq found (funcall ready))) (time-less-p nil end))
      (accept-process-output nil 0.5))
    found))

(ert-deftest rattle-test-modes ()
  (rattle-test-in "a.rt" "" (should (eq major-mode 'rattle-mode)))
  (rattle-test-in "a.antt" "" (should (eq major-mode 'antt-mode)))
  (rattle-test-in "rtly.toml" "" (should (eq major-mode 'rattle-toml-mode))))

(ert-deftest rattle-test-comments-and-indent ()
  (rattle-test-in "a.rt" "fn f() {\n/* a /* b */ c */\nx\n}\n"
    (indent-region (point-min) (point-max))
    (should (equal (buffer-string) "fn f() {\n    /* a /* b */ c */\n    x\n}\n"))
    (goto-char (point-max))
    (search-backward "c")
    (should (nth 4 (syntax-ppss))))
  (rattle-test-in "a.antt" "{- a -} b -- c\n"
    (search-forward "b")
    (should-not (nth 4 (syntax-ppss)))
    (search-forward "c")
    (should (nth 4 (syntax-ppss)))))

(ert-deftest rattle-test-errors-are-clickable ()
  (with-temp-buffer
    (insert "error[E0308]: mismatched types\n  --> src/lib.rt:12:5\n"
            "warning: unused\n --> src/other.rt:3:1\n")
    (compilation-mode)
    (let ((inhibit-read-only t))
      (compilation-parse-errors (point-min) (point-max)))
    (goto-char (point-min))
    (message "parsed re: %S %S %S"
             (re-search-forward (cadr (assq 'rattle compilation-error-regexp-alist-alist)) nil t)
             (memq 'rattle compilation-error-regexp-alist)
             (buffer-local-value 'compilation-error-regexp-alist (current-buffer)))
    (goto-char (point-min))
    (while (< (point) (point-max))
      (message "parsed: %S %S" (thing-at-point 'line t) (text-properties-at (point)))
      (forward-line 1))
    (goto-char (point-min))
    (let (found)
      (while (< (point) (point-max))
        (when-let* ((message (get-text-property (point) 'compilation-message)))
          (let* ((place (compilation--message->loc message))
                 (file (caar (compilation--loc->file-struct place))))
            (push (list file (compilation--loc->line place)
                        (compilation--message->type message))
                  found)))
        (forward-line 1))
      (should (member '("src/lib.rt" 12 2) found))
      (should (member '("src/other.rt" 3 1) found)))))

(ert-deftest rattle-test-lens-jobs ()
  (let (ran)
    (cl-letf (((symbol-function 'compile) (lambda (command &rest _) (push command ran))))
      (eglot-execute nil '(:command "rattlery.runTests" :title "Test"
                           :arguments [(:folder "file:///tmp" :target "//src:round_trip")]))
      (eglot-execute nil '(:command "rattlery.run"
                           :arguments [(:folder "file:///tmp" :target "//src:main")])))
    (should (equal (nreverse ran)
                   '("rtly test -- //src\\:round_trip" "rtly run --bin main")))))

(defmacro rattle-test-served (&rest body)
  "Run BODY in the library of RATTLE_PROJECT, with the server connected."
  `(let ((project (getenv "RATTLE_PROJECT")))
     (unless project
       (ert-skip "RATTLE_PROJECT is not set"))
     (with-current-buffer (find-file-noselect (expand-file-name "src/lib.rt" project))
       (let ((eglot-sync-connect 30))
         (unless (eglot-current-server)
           (apply #'eglot--connect (eglot--guess-contact))))
       (should (eglot-current-server))
       (goto-char (point-min))
       ,@body)))

(ert-deftest rattle-test-definition-on-a-seed ()
  (rattle-test-served
    (search-forward "join_nibbles(high")
    (search-backward "join_nibbles")
    (let ((ask (lambda (method)
                 (jsonrpc-request (eglot-current-server) method
                                  (list :textDocument (list :uri (eglot-path-to-uri (buffer-file-name)))
                                        :position (eglot--pos-to-lsp-position))))))
      (message "definition raw: %S" (funcall ask :textDocument/definition))
      (message "definition hover: %S" (funcall ask :textDocument/hover))
      (save-excursion
        (search-forward "high, low)")
        (search-backward "high")
        (message "definition local: %S" (funcall ask :textDocument/definition))))
    (save-excursion
      (goto-char (point-min))
      (search-forward "join_nibbles")
      (backward-char 3)
      (message "definition on use: %S" (jsonrpc-request (eglot-current-server) :textDocument/definition
                                  (list :textDocument (list :uri (eglot-path-to-uri (buffer-file-name)))
                                        :position (eglot--pos-to-lsp-position)))))
    (message "definition symbol: %S" (jsonrpc-request (eglot-current-server) :workspace/symbol '(:query "join_nibbles")))
    (let ((default-directory (getenv "RATTLE_PROJECT")))
      (message "definition disk: %s" (shell-command-to-string "cat rtly.toml rtly.lock | head -40; find .rtly -maxdepth 6 -ls | head -30")))
    (message "definition files: %S" (directory-files-recursively (getenv "RATTLE_PROJECT") ""))
    (let* ((items (rattle-test-wait
                   (lambda ()
                     (xref-backend-definitions
                      (xref-find-backend) (thing-at-point 'symbol)))))
           (file (xref-location-group (xref-item-location (car items)))))
      (message "definition: %s" file)
      (should (string-match-p "hex" file))
      (should-not (equal (expand-file-name file) (buffer-file-name))))))

(ert-deftest rattle-test-packages-and-goals-in-buffers ()
  (rattle-test-served
    (with-current-buffer (rattle-packages)
      (rattle-test-wait (lambda () (string-match-p "rattlery/hex" (buffer-string))))
      (message "%s" (buffer-string))
      (should (string-match-p "rattlery/hex" (buffer-string))))
    (search-forward "wrapping_add")
    (with-current-buffer (rattle-goals)
      (message "%s" (buffer-string))
      (should (> (buffer-size) 0)))))

;;; rattle-mode-test.el ends here
