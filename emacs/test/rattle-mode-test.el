;;; rattle-mode-test.el --- Tests of rattle-mode -*- lexical-binding: t; -*-

;;; Commentary:

;; RATTLE_PROJECT names a copy of tests/projects/colours with its packages.
;; RATTLE_SEED names a copy of github.com/rattlery/seeds.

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

(defmacro rattle-test-served (&rest body)
  "Run BODY in the library of RATTLE_PROJECT."
  `(rattle-test-in-file "RATTLE_PROJECT" "src/lib.rt"
     ,@body))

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
      (compilation--ensure-parse (point-max)))
    (let ((at (point-min))
          found)
      (while (setq at (next-single-property-change at 'compilation-message))
        (when-let* ((message (get-text-property at 'compilation-message)))
          (let ((place (compilation--message->loc message)))
            (push (list (caar (compilation--loc->file-struct place))
                        (compilation--loc->line place)
                        (compilation--message->type message))
                  found))))
      (should (equal (nreverse found)
                     '(("src/lib.rt" 12 2) ("src/other.rt" 3 1)))))))

(ert-deftest rattle-test-lens-jobs ()
  (let (ran)
    (cl-letf (((symbol-function 'compile) (lambda (command &rest _) (push command ran))))
      (eglot-execute nil '(:command "rattlery.runTests" :title "Test"
                           :arguments [(:folder "file:///tmp" :target "//src:round_trip")]))
      (eglot-execute nil '(:command "rattlery.run"
                           :arguments [(:folder "file:///tmp" :target "//src:main")])))
    (should (equal (nreverse ran)
                   '("rtly test -- //src\\:round_trip" "rtly run --bin main")))))

(defmacro rattle-test-in-file (variable name &rest body)
  "Run BODY in the file NAME under VARIABLE, with the server connected."
  (declare (indent 2))
  `(let ((folder (getenv ,variable)))
     (unless folder
       (ert-skip (concat ,variable " is not set")))
     (with-current-buffer (find-file-noselect (expand-file-name ,name folder))
       (let ((eglot-sync-connect 30))
         (unless (eglot-current-server)
           (apply #'eglot--connect (eglot--guess-contact))))
       (should (eglot-current-server))
       (goto-char (point-min))
       ,@body)))

(defun rattle-test-definition (text offset)
  "The file and line of the definition of the name OFFSET into TEXT."
  (goto-char (point-min))
  (search-forward text)
  (goto-char (+ (match-beginning 0) offset))
  (let ((items (rattle-test-wait
                (lambda ()
                  (xref-backend-definitions
                   (xref-find-backend) (thing-at-point 'symbol))))))
    (should items)
    (let ((place (xref-item-location (car items))))
      (cons (expand-file-name (xref-location-group place))
            (xref-location-line place)))))

(ert-deftest rattle-test-definition-on-a-seed ()
  (rattle-test-in-file "RATTLE_SEED" "hex/src/lib.rt"
    (should (equal (rattle-test-definition "encode_with(data, false)" 0)
                   (cons (buffer-file-name) 22)))))

(ert-deftest rattle-test-names-of-a-package ()
  (rattle-test-served
    (should (equal (cdr (rattle-test-definition "join_nibbles(high, low)" 13)) 25))
    (let ((found (xref-backend-apropos (xref-find-backend) "join_nibbles")))
      (should (string-match-p
               "rattlery/hex"
               (xref-location-group (xref-item-location (car found))))))))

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
